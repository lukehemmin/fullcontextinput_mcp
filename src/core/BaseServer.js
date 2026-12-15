import fs from 'fs';
import path from 'path';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

/**
 * MCP 서버의 기본 기능을 제공하는 베이스 클래스
 * Rate Limiting, 캐시, 기본 서버 설정을 담당
 */
export class BaseServer {
  constructor(name = 'fullcontextinput_mcp', version = '1.1.0', rootDir = null) {
    // 작업 영역 제한 (선택): 지정 시 이 경로 밖의 파일 접근을 차단
    const configuredRoot = rootDir || process.env.FULLCONTEXT_MCP_ROOT || null;
    this.rootDir = configuredRoot ? path.resolve(configuredRoot) : null;

    // MCP 서버 초기화
    this.server = new Server({
      name,
      version,
    }, {
      capabilities: {
        tools: {},
        resources: {},
      },
    });

    // Rate Limiting 설정
    this.rateLimiter = {
      lastRequestTime: 0,
      nextAllowedTime: 0,
      minDelay: 1000, // 최소 1초 대기
      requestCount: 0,
      resetTime: Date.now() + 60000 // 1분마다 리셋
    };
    
    // 파일 캐시 (중복 요청 방지)
    this.fileCache = new Map();
    this.cacheTimeout = 30000; // 30초 캐시
  }

  /**
   * 경로가 허용된 작업 영역 내부인지 확인
   * @param {string} inputPath - 검사할 경로
   * @returns {string} 원본 경로 (검증 통과 시)
   */
  /**
   * 심볼릭 링크와 상위 디렉토리 링크를 모두 해석한 실제 경로 계산
   * 존재하지 않는 하위 경로는 가장 가까운 존재하는 상위 디렉토리 기준으로 해석
   */
  resolveRealPath(targetPath, depth = 0) {
    if (depth > 40) {
      throw new Error('심볼릭 링크가 너무 깊거나 순환합니다.');
    }
    const resolved = path.resolve(targetPath);
    const tail = [];
    let current = resolved;

    let stat = null;
    while (true) {
      try {
        stat = fs.lstatSync(current);
        break;
      } catch (error) {
        const parent = path.dirname(current);
        if (parent === current) break;
        tail.unshift(path.basename(current));
        current = parent;
      }
    }

    let realBase;
    if (stat && stat.isSymbolicLink()) {
      let linkTarget = null;
      try {
        linkTarget = fs.readlinkSync(current);
      } catch (error) {
        linkTarget = null;
      }
      if (linkTarget !== null) {
        const absTarget = path.resolve(path.dirname(current), linkTarget);
        realBase = this.resolveRealPath(absTarget, depth + 1);
      } else {
        realBase = current;
      }
    } else {
      try {
        realBase = fs.realpathSync(current);
      } catch (error) {
        realBase = current;
      }
    }

    return tail.length > 0 ? path.join(realBase, ...tail) : realBase;
  }

  /**
   * 경로가 허용된 작업 영역 내부인지 확인 (심볼릭 링크 해석 포함)
   */
  validatePath(inputPath) {
    if (!this.rootDir) return inputPath;
    if (typeof inputPath !== 'string' || inputPath.trim() === '') {
      throw new Error('유효한 경로가 아닙니다.');
    }
    const rootReal = this.resolveRealPath(this.rootDir);
    const resolvedReal = this.resolveRealPath(inputPath);
    const relative = path.relative(rootReal, resolvedReal);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error(`허용된 작업 영역 밖의 경로입니다: ${inputPath} (허용 루트: ${this.rootDir})`);
    }
    return inputPath;
  }

  /**
   * glob 패턴이 허용된 작업 영역 내부를 가리키는지 확인
   */
  validateGlobPattern(pattern, workspacePath = '.') {
    if (!this.rootDir) return;
    if (typeof pattern !== 'string' || pattern.trim() === '') {
      throw new Error('유효한 패턴이 아닙니다.');
    }
    const segments = pattern.split(/[\\/]+/);
    if (segments.includes('..')) {
      throw new Error(`상위 디렉토리 참조(..)는 허용되지 않습니다: ${pattern}`);
    }
    const fullPattern = path.isAbsolute(pattern) ? pattern : path.resolve(workspacePath, pattern);
    // glob 매직 문자 이전까지의 경로를 검증 (심볼릭 링크 해석 포함)
    const magicIndex = fullPattern.search(/[*?[\]{}()]/);
    const literalPrefix = magicIndex === -1 ? fullPattern : fullPattern.slice(0, magicIndex);
    const resolvedPrefix = path.resolve(literalPrefix || path.sep);
    const rootReal = this.resolveRealPath(this.rootDir);
    const prefixReal = this.resolveRealPath(resolvedPrefix);
    const relative = path.relative(rootReal, prefixReal);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error(`허용된 작업 영역 밖의 패턴입니다: ${pattern} (허용 루트: ${this.rootDir})`);
    }
  }

  /**
   * Rate Limiting 및 지연 처리
   * 서버 과부하 방지를 위한 요청 제한
   */
  async waitForRateLimit() {
    const now = Date.now();
    
    // 1분마다 카운터 리셋
    if (now > this.rateLimiter.resetTime) {
      this.rateLimiter.requestCount = 0;
      this.rateLimiter.resetTime = now + 60000;
    }
    
    // 요청 수 증가
    this.rateLimiter.requestCount++;
    
    // 요청이 많을수록 최소 간격이 길어짐
    let minDelay = this.rateLimiter.minDelay;
    if (this.rateLimiter.requestCount > 10) {
      minDelay = 2000; // 2초 간격
    } else if (this.rateLimiter.requestCount > 5) {
      minDelay = 1500; // 1.5초 간격
    }
    
    // 동시 요청에서도 제한이 유지되도록 다음 허용 시각을 미리 예약
    const scheduledTime = Math.max(now, this.rateLimiter.nextAllowedTime);
    const delayNeeded = scheduledTime - now;
    this.rateLimiter.nextAllowedTime = scheduledTime + minDelay;
    this.rateLimiter.lastRequestTime = scheduledTime;
    
    // 대기 시간이 있으면 대기
    if (delayNeeded > 0) {
      await new Promise(resolve => setTimeout(resolve, delayNeeded));
    }
  }

  /**
   * 파일 캐시 조회
   * @param {string} filePath - 파일 경로
   * @returns {Object|null} 캐시된 내용 또는 null
   */
  getCachedFile(filePath) {
    const cacheKey = path.resolve(filePath);
    const cached = this.fileCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
      return cached.data;
    }
    if (cached) {
      this.fileCache.delete(cacheKey); // 만료된 캐시 삭제
    }
    return null;
  }

  /**
   * 파일 캐시 저장
   * @param {string} filePath - 파일 경로
   * @param {Object} data - 저장할 데이터
   */
  setCachedFile(filePath, data) {
    const cacheKey = path.resolve(filePath);
    if (this.fileCache.has(cacheKey)) {
      this.fileCache.delete(cacheKey); // LRU 갱신
    }
    // 캐시 크기 제한 (100개)
    if (this.fileCache.size >= 100) {
      const oldestKey = this.fileCache.keys().next().value;
      this.fileCache.delete(oldestKey);
    }
    
    this.fileCache.set(cacheKey, {
      data,
      timestamp: Date.now()
    });
  }

  /**
   * 파일 캐시 무효화
   * @param {string} filePath - 파일 경로
   */
  invalidateCache(filePath) {
    this.fileCache.delete(path.resolve(filePath));
  }

  /**
   * 캐시 전체 정리
   */
  clearCache() {
    this.fileCache.clear();
  }

  /**
   * 서버 시작
   */
  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error(`fullcontextinput_mcp MCP 서버가 시작되었습니다.`);
  }

  /**
   * 서버 인스턴스 반환
   */
  getServer() {
    return this.server;
  }
}
