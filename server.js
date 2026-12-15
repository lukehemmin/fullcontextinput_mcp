#!/usr/bin/env node

/**
 * FullContextInput MCP 서버 진입점
 * 
 * 리팩토링된 모듈식 구조:
 * - src/core/ : 핵심 기능 (BaseServer, FileUtils)
 * - src/handlers/ : 기능별 핸들러 (File, Directory, Analysis, Write)  
 * - src/tools/ : MCP 도구 정의
 * - server.js : 메인 진입점 (간소화됨)
 * 
 * 버전: 1.2.5
 */

import { FullContextInputMCPServer } from './src/FullContextInputMCPServer.js';

// 작업 영역 루트 옵션 파싱 (--root <path> 또는 --root=<path>, 환경변수 FULLCONTEXT_MCP_ROOT)
function parseRootArg(argv) {
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) {
      return argv[i + 1];
    }
    if (argv[i].startsWith('--root=')) {
      return argv[i].slice('--root='.length);
    }
  }
  return null;
}

// 서버 인스턴스 생성 및 실행
const server = new FullContextInputMCPServer({ rootDir: parseRootArg(process.argv) });

// 에러 핸들링
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

// 서버 시작
server.run().catch((error) => {
  console.error('서버 시작 실패:', error);
  process.exit(1);
});
