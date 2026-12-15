import fs from 'fs';
import { FileUtils } from './FileUtils.js';

/**
 * 코드 검증 및 안전장치 시스템
 * AI의 코드 수정 시 발생할 수 있는 문제들을 사전에 감지하고 방지
 */
export class CodeValidator {
  /**
   * 파일 전체 교체 시 검증
   * @param {string} filePath - 대상 파일 경로
   * @param {string} newContent - 새로운 내용
   * @param {string} originalContent - 원본 내용 (선택사항)
   * @returns {Object} 검증 결과
   */
  static validateCompleteReplace(filePath, newContent, originalContent = null) {
    const validation = {
      isValid: true,
      warnings: [],
      errors: [],
      suggestions: []
    };

    // 원본 파일 읽기 (제공되지 않은 경우)
    if (!originalContent && fs.existsSync(filePath)) {
      originalContent = fs.readFileSync(filePath, 'utf8');
    }

    // 1. 기본 구문 검사
    const syntaxCheck = CodeValidator.validateSyntax(newContent, filePath);
    if (!syntaxCheck.isValid) {
      validation.errors.push(...syntaxCheck.errors);
      validation.isValid = false;
    }

    // 2. 코드 완성도 검사
    const completenessCheck = CodeValidator.validateCompleteness(newContent);
    if (!completenessCheck.isComplete) {
      validation.warnings.push(...completenessCheck.issues);
    }

    // 3. 원본과의 비교 분석
    if (originalContent) {
      const comparisonCheck = CodeValidator.compareWithOriginal(originalContent, newContent);
      validation.warnings.push(...comparisonCheck.warnings);
      validation.suggestions.push(...comparisonCheck.suggestions);
      
      // 심각한 변경사항 감지
      if (comparisonCheck.majorChanges) {
        validation.warnings.push('⚠️ 대량 코드 변경이 감지되었습니다. 신중히 검토하세요.');
      }
    }

    // 4. 파일 크기 급격한 변화 감지
    if (originalContent) {
      const sizeDiff = Math.abs(newContent.length - originalContent.length) / originalContent.length;
      if (sizeDiff > 0.5) { // 50% 이상 변화
        validation.warnings.push(`⚠️ 파일 크기가 ${Math.round(sizeDiff * 100)}% 변했습니다.`);
      }
    }

    return validation;
  }

  /**
   * Diff 수정 시 검증
   * @param {string} filePath - 대상 파일 경로  
   * @param {number} startLine - 시작 라인
   * @param {number} endLine - 끝 라인
   * @param {string} newContent - 새로운 내용
   * @returns {Object} 검증 결과
   */
  static validateDiffModification(filePath, startLine, endLine, newContent) {
    const validation = {
      isValid: true,
      warnings: [],
      errors: [],
      suggestions: []
    };

    if (!fs.existsSync(filePath)) {
      validation.errors.push(`❌ 파일이 존재하지 않습니다: ${filePath}`);
      validation.isValid = false;
      return validation;
    }

    const originalContent = fs.readFileSync(filePath, 'utf8');
    const originalLines = originalContent.split('\n');
    const totalLines = originalLines.length;

    // 1. 라인 범위 유효성 검사
    if (startLine < 1 || startLine > totalLines) {
      validation.errors.push(`❌ 시작 라인이 잘못되었습니다: ${startLine} (1-${totalLines} 범위)`);
      validation.isValid = false;
    }

    if (endLine < startLine || endLine > totalLines) {
      validation.errors.push(`❌ 끝 라인이 잘못되었습니다: ${endLine} (${startLine}-${totalLines} 범위)`);
      validation.isValid = false;
    }

    if (!validation.isValid) return validation;

    // 2. 수정 범위 분석
    const originalRange = originalLines.slice(startLine - 1, endLine).join('\n');
    const rangeAnalysis = CodeValidator.analyzeDiffRange(originalRange, newContent);
    
    validation.warnings.push(...rangeAnalysis.warnings);
    validation.suggestions.push(...rangeAnalysis.suggestions);

    // 3. 컨텍스트 무결성 검사
    const contextCheck = CodeValidator.validateContext(originalLines, startLine, endLine, newContent);
    validation.warnings.push(...contextCheck.warnings);

    // 4. 대량 삭제 감지
    const deletedLines = endLine - startLine + 1;
    const newLines = newContent.split('\n').length;
    
    if (deletedLines > 50 && newLines < deletedLines * 0.3) {
      validation.warnings.push(`🚨 대량 코드 삭제 감지: ${deletedLines}줄 → ${newLines}줄`);
    }

    return validation;
  }

  /**
   * 기본 구문 검사
   */
  static validateSyntax(content, filePath = '') {
    const result = {
      isValid: true,
      errors: []
    };

    const ext = FileUtils.getFileExtension(filePath);
    
    // JavaScript/TypeScript 기본 검사
    if (['js', 'ts', 'jsx', 'tsx'].includes(ext)) {
      // 괄호 매칭 검사 (jsx/tsx는 JSX 텍스트 노드 내부를 무시)
      const brackets = CodeValidator.checkBracketMatching(content, { jsx: ext === 'jsx' || ext === 'tsx' });
      if (!brackets.isValid) {
        result.isValid = false;
        result.errors.push(`❌ 괄호 매칭 오류: ${brackets.error}`);
      }

      // 기본 문법 오류 검사
      const syntax = CodeValidator.checkBasicSyntax(content);
      if (!syntax.isValid) {
        result.errors.push(...syntax.errors);
        result.isValid = false;
      }
    }

    return result;
  }

  /**
   * 코드 완성도 검사
   */
  static validateCompleteness(content) {
    const result = {
      isComplete: true,
      issues: []
    };

    // 1. 불완전한 함수/클래스 감지
    const incompleteStructures = CodeValidator.findIncompleteStructures(content);
    if (incompleteStructures.length > 0) {
      result.isComplete = false;
      result.issues.push(`⚠️ 불완전한 구조체 발견: ${incompleteStructures.join(', ')}`);
    }

    // 2. 중단된 코드 라인 감지
    if (CodeValidator.looksTruncated(content)) {
      result.isComplete = false;
      result.issues.push('⚠️ 코드가 중간에 잘린 것 같습니다.');
    }

    // 3. 빈 함수/클래스 감지
    const emptyStructures = CodeValidator.findEmptyStructures(content);
    if (emptyStructures.length > 0) {
      result.issues.push(`💡 빈 구조체 발견: ${emptyStructures.join(', ')}`);
    }

    return result;
  }

  /**
   * 원본과 비교 분석
   */
  static compareWithOriginal(originalContent, newContent) {
    const result = {
      warnings: [],
      suggestions: [],
      majorChanges: false
    };

    const originalLines = originalContent.split('\n');
    const newLines = newContent.split('\n');

    // 라인 수 변화 분석
    const lineDiff = newLines.length - originalLines.length;
    if (Math.abs(lineDiff) > originalLines.length * 0.3) { // 30% 이상 변화
      result.majorChanges = true;
      result.warnings.push(`📊 라인 수 대폭 변화: ${originalLines.length} → ${newLines.length} (${lineDiff >= 0 ? '+' : ''}${lineDiff})`);
    }

    // 함수/클래스 유실 검사
    const originalFunctions = CodeValidator.extractFunctions(originalContent);
    const newFunctions = CodeValidator.extractFunctions(newContent);
    
    const lostFunctions = originalFunctions.filter(func => !newFunctions.includes(func));
    if (lostFunctions.length > 0) {
      result.warnings.push(`🚨 함수 유실 가능성: ${lostFunctions.join(', ')}`);
    }

    // 중요한 키워드 유실 검사
    const importantKeywords = ['export', 'import', 'class', 'function', 'async', 'await'];
    for (const keyword of importantKeywords) {
      const originalCount = (originalContent.match(new RegExp(`\\b${keyword}\\b`, 'g')) || []).length;
      const newCount = (newContent.match(new RegExp(`\\b${keyword}\\b`, 'g')) || []).length;
      
      if (newCount < originalCount * 0.7) { // 30% 이상 감소
        result.warnings.push(`⚠️ '${keyword}' 키워드 감소: ${originalCount} → ${newCount}`);
      }
    }

    return result;
  }

  /**
   * 코드가 중간에 잘린 것으로 보이는지 확인
   * 스프레드 연산자(...) 등 정상적인 코드와 구분하기 위해 마지막 줄/명시적 마커만 검사
   */
  static looksTruncated(content) {
    if (typeof content !== 'string') return false;
    const trimmed = content.trimEnd();
    if (!trimmed) return false;

    // 명시적인 잘림 마커
    if (/<truncated\b|\[truncated\]/i.test(trimmed)) {
      return true;
    }

    const lines = trimmed.split('\n');
    const lastLine = lines[lines.length - 1].trim();
    // 마지막 줄이 말줄임표로 끝나는 경우 (주석 제외하지 않음)
    return lastLine.endsWith('...') || lastLine.endsWith('…') || /^\/\/\s*\.\.\./.test(lastLine);
  }

  // 헬퍼 메서드들
  /**
   * 괄호 매칭 검사 (문자열/주석/템플릿 리터럴/정규식 리터럴 내부는 무시)
   */
  static checkBracketMatching(content, options = {}) {
    const jsxEnabled = Boolean(options.jsx);
    const brackets = { '(': ')', '[': ']', '{': '}' };
    const closing = new Set([')', ']', '}']);
    const n = content.length;

    const regexKeywords = new Set([
      'return', 'typeof', 'instanceof', 'case', 'in', 'of', 'delete',
      'void', 'throw', 'new', 'yield', 'await', 'else', 'do'
    ]);
    const regexAllowedAfterChar = new Set([
      '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '^', '~', '<', '>'
    ]);
    const jsxAllowedAfterChar = new Set([
      '(', ',', '=', ':', '[', '{', '}', ';', '?', '!', '&', '|', '>'
    ]);
    const jsxAllowedAfterWord = new Set([
      'return', 'case', 'default', 'else', 'do', 'yield', 'await'
    ]);

    const fail = (message) => ({
      next: -1,
      error: { isValid: false, error: message }
    });

    // 문자열 스킵: i는 여는 따옴표 위치
    const skipQuoted = (i, quote) => {
      const start = i;
      i++;
      while (i < n) {
        const c = content[i];
        if (c === '\\') { i += 2; continue; }
        if (c === quote) return { next: i + 1, error: null };
        if (c === '\n' || c === '\r') {
          return fail(`위치 ${start}에서 시작한 문자열이 닫히지 않음`);
        }
        i++;
      }
      return fail(`위치 ${start}에서 시작한 문자열이 닫히지 않음`);
    };

    // 정규식 리터럴 스킵: 같은 줄 안에서 닫히는 경우만, 아니면 -1
    const skipRegex = (i) => {
      let j = i + 1;
      let inClass = false;
      while (j < n) {
        const c = content[j];
        if (c === '\n' || c === '\r') return -1;
        if (c === '\\') { j += 2; continue; }
        if (c === '[') { inClass = true; j++; continue; }
        if (c === ']') { inClass = false; j++; continue; }
        if (c === '/' && !inClass) {
          j++;
          while (j < n && /[a-z]/i.test(content[j])) j++;
          return j;
        }
        j++;
      }
      return -1;
    };

    // JSX 태그 파싱 (start는 '<' 위치)
    // 반환: { next, closing, selfClosing, error } 또는 null(JSX 아님)
    function parseTag(start) {
      let i = start + 1;
      if (i >= n) return null;

      // 프래그먼트 <>
      if (content[i] === '>') {
        return { closing: false, selfClosing: false, next: i + 1 };
      }

      // 닫는 태그 </>
      if (content[i] === '/') {
        i++;
        if (content[i] === '>') {
          return { closing: true, selfClosing: false, next: i + 1 };
        }
        const nameMatch = /^[A-Za-z_$][\w$.:-]*/.exec(content.slice(i));
        if (!nameMatch) return null;
        i += nameMatch[0].length;
        while (i < n && /\s/.test(content[i])) i++;
        if (content[i] !== '>') return null;
        return { closing: true, selfClosing: false, next: i + 1 };
      }

      const nameMatch = /^[A-Za-z_$][\w$.:-]*/.exec(content.slice(i));
      if (!nameMatch) return null;
      i += nameMatch[0].length;

      // 속성 파싱
      while (i < n) {
        const ch = content[i];
        if (/\s/.test(ch)) { i++; continue; }
        if (ch === '>') {
          return { closing: false, selfClosing: false, next: i + 1 };
        }
        if (ch === '/' && content[i + 1] === '>') {
          return { closing: false, selfClosing: true, next: i + 2 };
        }
        if (ch === '{') {
          // 스프레드 속성 {...props}
          const res = scanCode(i + 1, true);
          if (res.error) return res;
          i = res.next;
          continue;
        }
        const attrMatch = /^[A-Za-z_$][\w$:-]*/.exec(content.slice(i));
        if (!attrMatch) return null;
        i += attrMatch[0].length;
        while (i < n && /\s/.test(content[i])) i++;
        if (content[i] === '=') {
          i++;
          while (i < n && /\s/.test(content[i])) i++;
          const v = content[i];
          if (v === '"' || v === "'") {
            const res = skipQuoted(i, v);
            if (res.error) return res;
            i = res.next;
          } else if (v === '{') {
            const res = scanCode(i + 1, true);
            if (res.error) return res;
            i = res.next;
          } else {
            return null;
          }
        }
      }
      return null;
    }

    // JSX 요소 파싱 (텍스트 노드 내부의 괄호 등은 무시)
    function parseJsxElement(start) {
      const open = parseTag(start);
      if (!open) return null;
      if (open.error) return open;
      if (open.closing) return null;
      if (open.selfClosing) return { next: open.next, error: null };

      let i = open.next;
      while (i < n) {
        const ch = content[i];
        if (ch === '{') {
          // JSX 표현식 {...}
          const res = scanCode(i + 1, true);
          if (res.error) return res;
          i = res.next;
          continue;
        }
        if (ch === '<') {
          if (content[i + 1] === '/') {
            const close = parseTag(i);
            if (!close) return null;
            if (close.error) return close;
            return { next: close.next, error: null };
          }
          const child = parseJsxElement(i);
          if (child && child.error) return child;
          if (child) { i = child.next; continue; }
          // JSX로 파싱되지 않으면 일반 텍스트로 간주
          i++;
          continue;
        }
        i++;
      }
      // 닫히지 않음 → JSX가 아닌 것으로 처리
      return null;
    }

    // 코드 영역 스캔
    // stopOnBrace=true면 대응하는 '}'를 만나면 그 다음 인덱스를 반환
    function scanCode(start, stopOnBrace) {
      const stack = [];
      let i = start;
      let lastChar = '';
      let lastWord = '';

      const canStartRegex = () => {
        if (!lastChar) return true;
        if (regexAllowedAfterChar.has(lastChar)) return true;
        return regexKeywords.has(lastWord);
      };

      const canStartJsx = () => {
        if (!lastChar) return true;
        if (jsxAllowedAfterChar.has(lastChar)) return true;
        return jsxAllowedAfterWord.has(lastWord);
      };

      while (i < n) {
        const char = content[i];

        // 한 줄 주석
        if (char === '/' && content[i + 1] === '/') {
          i += 2;
          while (i < n && content[i] !== '\n') i++;
          continue;
        }
        // 블록 주석
        if (char === '/' && content[i + 1] === '*') {
          const end = content.indexOf('*/', i + 2);
          if (end === -1) return fail(`위치 ${i}에서 시작한 블록 주석이 닫히지 않음`);
          i = end + 2;
          continue;
        }
        // 정규식 리터럴
        if (char === '/' && canStartRegex()) {
          const next = skipRegex(i);
          if (next !== -1) {
            i = next;
            lastChar = '/';
            lastWord = '';
            continue;
          }
        }
        // 문자열
        if (char === '"' || char === "'") {
          const res = skipQuoted(i, char);
          if (res.error) return res;
          i = res.next;
          lastChar = char;
          lastWord = '';
          continue;
        }
        // 템플릿 리터럴
        if (char === '`') {
          const templateStart = i;
          i++;
          let closed = false;
          while (i < n) {
            if (content[i] === '\\') { i += 2; continue; }
            if (content[i] === '`') { i++; closed = true; break; }
            if (content[i] === '$' && content[i + 1] === '{') {
              const res = scanCode(i + 2, true);
              if (res.error) return res;
              i = res.next;
              continue;
            }
            i++;
          }
          if (!closed) return fail(`위치 ${templateStart}에서 시작한 템플릿 문자열이 닫히지 않음`);
          lastChar = '`';
          lastWord = '';
          continue;
        }
        // JSX 요소 (jsx/tsx 파일에 한해)
        if (jsxEnabled && char === '<' && canStartJsx()) {
          const nextChar = content[i + 1] || '';
          if (nextChar === '/' || nextChar === '>' || /[A-Za-z_$]/.test(nextChar)) {
            const jsx = parseJsxElement(i);
            if (jsx && jsx.error) return jsx;
            if (jsx) {
              i = jsx.next;
              lastChar = '>';
              lastWord = '';
              continue;
            }
          }
        }
        // 식별자 추적 (정규식/JSX 판별용)
        if (/[A-Za-z_$]/.test(char)) {
          let j = i;
          while (j < n && /[A-Za-z0-9_$]/.test(content[j])) j++;
          lastWord = content.slice(i, j);
          lastChar = content[j - 1];
          i = j;
          continue;
        }
        // 공백은 직전 토큰 정보 유지
        if (/\s/.test(char)) {
          i++;
          continue;
        }

        if (char in brackets) {
          stack.push({ char, pos: i });
          lastChar = char;
          lastWord = '';
          i++;
          continue;
        }

        if (closing.has(char)) {
          if (char === '}' && stopOnBrace && stack.length === 0) {
            return { next: i + 1, error: null };
          }
          if (stack.length === 0) {
            return fail(`위치 ${i}에서 열린 괄호 없이 닫힌 괄호 발견`);
          }
          const last = stack.pop();
          if (brackets[last.char] !== char) {
            return fail(`위치 ${i}에서 괄호 불일치: '${last.char}' vs '${char}'`);
          }
          lastChar = char;
          lastWord = '';
          i++;
          continue;
        }

        lastChar = char;
        lastWord = '';
        i++;
      }

      if (stopOnBrace && stack.length === 0) {
        return fail(`위치 ${start}에서 시작한 표현식이 닫히지 않음`);
      }
      if (stack.length > 0) {
        const last = stack[stack.length - 1];
        return fail(`${stack.length}개의 괄호가 닫히지 않음 (열린 위치: ${last.pos})`);
      }
      return { next: i, error: null };
    }

    const result = scanCode(0, false);
    if (result.error) return result.error;
    return { isValid: true };
  }

  static checkBasicSyntax(content) {
    const result = { isValid: true, errors: [] };
    
    // 기본적인 JavaScript 문법 오류들 검사
    const lines = content.split('\n');
    
    lines.forEach((line, index) => {
      const trimmed = line.trim();
      
      // 세미콜론 누락 (간단한 검사)
      if (trimmed.length > 0 && 
          !trimmed.endsWith(';') && 
          !trimmed.endsWith('{') && 
          !trimmed.endsWith('}') &&
          !trimmed.startsWith('//') &&
          !trimmed.startsWith('*') &&
          !trimmed.includes('//')) {
        // 몇 가지 예외 제외하고 세미콜론 누락 경고는 너무 많을 수 있으므로 생략
      }
    });
    
    return result;
  }

  static findIncompleteStructures(content) {
    const incomplete = [];
    
    // 불완전한 함수 찾기
    const functionMatches = content.match(/function\s+\w+\s*\([^)]*\)\s*\{/g) || [];
    const asyncFunctionMatches = content.match(/async\s+function\s+\w+\s*\([^)]*\)\s*\{/g) || [];
    const arrowFunctionMatches = content.match(/\w+\s*=\s*\([^)]*\)\s*=>\s*\{/g) || [];
    
    // 간단한 검사: 함수 선언이 있는데 대응하는 닫는 괄호가 부족한지 확인
    const totalFunctions = functionMatches.length + asyncFunctionMatches.length + arrowFunctionMatches.length;
    const openBraces = (content.match(/\{/g) || []).length;
    const closeBraces = (content.match(/\}/g) || []).length;
    
    if (totalFunctions > 0 && openBraces > closeBraces) {
      incomplete.push(`${totalFunctions}개 함수 중 일부 미완성`);
    }
    
    return incomplete;
  }

  static findEmptyStructures(content) {
    const empty = [];
    
    // 빈 함수 찾기
    const emptyFunctions = content.match(/function\s+\w+\s*\([^)]*\)\s*\{\s*\}/g) || [];
    if (emptyFunctions.length > 0) {
      empty.push(`${emptyFunctions.length}개 빈 함수`);
    }
    
    return empty;
  }

  static extractFunctions(content) {
    const functions = [];
    
    // 함수 선언
    const functionMatches = content.match(/(?:function\s+|async\s+function\s+)(\w+)/g) || [];
    functionMatches.forEach(match => {
      const name = match.replace(/(?:async\s+)?function\s+/, '');
      if (name) functions.push(name);
    });

    // 변수에 할당된 화살표 함수 / 함수 표현식
    const assignmentRegex = /(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|\w+\s*=>)/g;
    let match;
    while ((match = assignmentRegex.exec(content)) !== null) {
      functions.push(match[1]);
    }
    
    return [...new Set(functions)]; // 중복 제거
  }

  static analyzeDiffRange(originalRange, newContent) {
    const result = {
      warnings: [],
      suggestions: []
    };

    // 너무 많은 변경 감지
    const similarity = CodeValidator.calculateSimilarity(originalRange, newContent);
    if (similarity < 0.3) { // 30% 미만 유사도
      result.warnings.push('⚠️ 원본과 매우 다른 코드입니다. 의도한 수정인지 확인하세요.');
    }

    return result;
  }

  static validateContext(originalLines, startLine, endLine, newContent) {
    const result = { warnings: [] };
    
    // 수정 전후 라인의 들여쓰기 검사
    if (startLine > 1) {
      const prevLine = originalLines[startLine - 2];
      const newFirstLine = newContent.split('\n')[0];
      
      const prevIndent = prevLine.match(/^\s*/)[0].length;
      const newIndent = newFirstLine.match(/^\s*/)[0].length;
      
      if (Math.abs(prevIndent - newIndent) > 4) {
        result.warnings.push('⚠️ 들여쓰기가 주변 코드와 일치하지 않습니다.');
      }
    }
    
    return result;
  }

  static calculateSimilarity(text1, text2) {
    // 간단한 유사도 계산 (실제로는 더 정교한 알고리즘 사용 가능)
    const words1 = text1.toLowerCase().split(/\W+/);
    const words2 = text2.toLowerCase().split(/\W+/);
    
    const set1 = new Set(words1);
    const set2 = new Set(words2);
    const intersection = new Set([...set1].filter(x => set2.has(x)));
    const union = new Set([...set1, ...set2]);
    
    return intersection.size / union.size;
  }

  /**
   * AI를 위한 안전 가이드라인 생성
   */
  static generateAIGuidelines(filePath, operation = 'modify') {
    const guidelines = [];
    
    guidelines.push('🤖 AI 코드 수정 안전 가이드라인:');
    guidelines.push('1. ✅ 기존 코드를 완전히 이해하고 수정하세요');
    guidelines.push('2. ✅ 함수/클래스 구조를 반드시 보존하세요');
    guidelines.push('3. ✅ Import/Export 문을 누락하지 마세요');
    guidelines.push('4. ✅ 주석과 문서화도 함께 유지하세요');
    guidelines.push('5. 🚨 코드가 중간에 잘리면 "...계속" 이라고 명시하세요');
    guidelines.push('6. 🚨 불확실하면 diff 방식을 사용하세요');
    
    if (operation === 'complete') {
      guidelines.push('7. 📝 전체 교체 시: 모든 기존 기능을 포함해야 합니다');
    } else if (operation === 'diff') {
      guidelines.push('7. 📝 부분 수정 시: 정확한 라인 번호를 확인하세요');
    }
    
    return guidelines.join('\n');
  }
}
