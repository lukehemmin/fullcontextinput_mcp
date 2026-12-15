# FullContextInput MCP

[English](README.md) | **한국어**

[![NPM Version](https://img.shields.io/npm/v/fullcontextinput_mcp.svg)](https://www.npmjs.com/package/fullcontextinput_mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Downloads](https://img.shields.io/npm/dm/fullcontextinput_mcp.svg)](https://www.npmjs.com/package/fullcontextinput_mcp)

FullContextInput은 AI 코딩 도구가 소스 파일을 읽고, 디렉토리 전체의 코드 컨텍스트를 수집하고, 파일을 수정할 수 있게 해 주는 로컬 MCP 서버입니다. Windows, macOS, Linux를 지원하며 Node.js 18 이상이 필요합니다.

## 설치

```bash
npm install -g fullcontextinput_mcp
```

npm 패키지 이름은 `fullcontextinput_mcp`이고, MCP 클라이언트 설정에 쓰는 실행 명령은 `fullcontextinput-mcp`입니다.

## MCP 클라이언트 연결

**Claude Desktop**은 `claude_desktop_config.json`, **Cursor**는 프로젝트의 `.cursor/mcp.json` 또는 전역 설정인 `~/.cursor/mcp.json`을 사용합니다. **Windsurf**는 MCP 설정에서 `mcp_config.json`을 열어 편집하세요. 기존에 등록한 서버가 있다면 설정 전체를 덮어쓰지 말고 `mcpServers`에 아래 항목만 추가하세요.

```json
{
  "mcpServers": {
    "fullcontextinput_mcp": {
      "command": "fullcontextinput-mcp",
      "args": []
    }
  }
}
```

**VS Code의 GitHub Copilot**에서는 워크스페이스 루트의 `.vscode/mcp.json`을 사용합니다. 최상위 키는 `mcpServers`가 아니라 `servers`입니다.

```json
{
  "servers": {
    "fullcontextinput_mcp": {
      "type": "stdio",
      "command": "fullcontextinput-mcp",
      "args": []
    }
  }
}
```

설정을 저장한 뒤 클라이언트를 다시 로드하거나 재시작하세요. 클라이언트가 실행 명령을 찾지 못한다면 설치된 실행 파일의 절대 경로를 지정하세요.

## 사용 예시

AI 코딩 도구에 다음과 같이 요청해 보세요.

- “`@src/components`의 하위 디렉토리까지 읽고 컴포넌트 간 관계를 요약해 주세요.”
- “`src/**/*.ts`에 해당하는 파일 중 라우팅 관련 파일을 찾아 주세요.”
- “`main.js`의 15–25줄을 보여 주세요.”
- “`server.js`의 50–80줄을 수정하고 백업을 남겨 주세요.”

## 사용 가능한 도구

| 작업 | 도구 |
| --- | --- |
| 프롬프트에서 파일 및 디렉토리 경로 추출 | `analyze_prompt_for_files`, `extract_file_content` |
| 파일 검색 및 메타데이터 확인 | `find_files`, `get_file_info`, `read_directory_structure` |
| 파일 전체, 특정 줄 범위 또는 청크 읽기 | `read_file_content`, `read_file_lines`, `read_file_chunk`, `read_file_smart` |
| 하위 디렉토리까지 소스 파일 읽기 | `read_directory_context` |
| 파일 생성·추가·덮어쓰기 또는 특정 줄 범위 교체·삭제 | `write_file_complete`, `write_file_diff`, `append_to_file`, `delete_lines` |
| 백업 생성 및 복원 | `create_safety_backup`, `restore_from_backup` |
| 변경 사항 분석 및 파일 무결성 검증 | `analyze_code_changes`, `validate_code_integrity` |
| 수정 전략 수립 및 사전 조건 확인 | `suggest_safe_edit_strategy`, `get_ai_safety_guidelines`, `check_prerequisites` |

## 파일과 디렉토리 읽기

처음 보는 저장소라면 `read_directory_structure`로 시작하세요. **파일 내용 없이** 디렉토리 트리와 파일 메타데이터를 확인할 수 있습니다. 그런 다음 필요한 하위 디렉토리에 `read_directory_context`를 사용하면 소스 파일의 내용을 재귀적으로 읽습니다. `node_modules`, `.git`, `dist`, `build` 같은 디렉토리는 건너뜁니다. 바이너리 파일은 지원하지 않습니다.

| `read_directory_context` 인자 | 설명 | 기본값 |
| --- | --- | --- |
| `directory_path` | 읽을 디렉토리 경로 | 필수 |
| `max_depth` | 최대 탐색 깊이 | `10` |
| `max_files` | 최대 파일 수 | `50` |
| `max_file_size` | 파일당 크기 제한(바이트) | `51200` |
| `max_total_size` | 전체 컨텍스트 크기 제한(바이트) | `512000` |
| `include_extensions` | 포함할 파일 확장자 목록 | 일반적인 소스 확장자 |
| `prioritize_important` | 중요한 파일을 우선해서 읽을지 여부 | `true` |

예를 들어 컴포넌트 검토 범위를 TypeScript 파일로 좁히려면 다음 인자를 사용하세요.

```json
{
  "directory_path": "src/components",
  "max_depth": 3,
  "max_files": 20,
  "include_extensions": [".ts", ".tsx"]
}
```

파일 하나를 통째로 읽을 때는 `read_file_content`를 사용하세요. `read_file_smart`는 큰 파일을 청크로 나눠 읽고, `read_file_chunk`는 지정한 청크를 읽습니다. 두 도구 모두 기본값은 청크당 200줄이고 청크 번호는 `0`부터 시작합니다. 필요한 줄 범위를 알고 있다면 `read_file_lines`에 `file_path`, `start_line`, `end_line`을 전달하세요. 줄 번호는 `1`부터 시작합니다.

패턴으로 파일을 찾으려면 `find_files`에 `pattern`(예: `src/**/*.ts`)과 `workspace_path`를 전달하세요. 자연어 요청에서 파일 경로를 추출하려면 `extract_file_content`에 `prompt`를, 적합한 도구를 추천받으려면 `analyze_prompt_for_files`에 `user_prompt`를 전달하세요. 두 도구 모두 `workspace_path`를 선택적으로 받습니다.

## 파일 수정과 백업

- **파일 전체 교체:** `write_file_complete`에 `file_path`와 `content`를 전달하세요. `encoding`은 선택 사항이며 기본값은 `utf8`입니다. 상위 디렉토리가 없으면 자동으로 만들고, 기존 파일은 덮어쓰기 전에 백업합니다.
- **파일 일부 교체:** `write_file_diff`에 `file_path`, `start_line`, `end_line`, `new_content`를 전달하세요. 시작 줄과 끝 줄을 모두 포함하고 줄 번호는 `1`부터 시작합니다. 이름과 달리 unified diff가 아니라 교체할 텍스트를 받습니다. `backup`의 기본값은 `true`입니다.
- **변경 검토 및 복구:** `analyze_code_changes`와 `validate_code_integrity`로 변경 내용과 파일 무결성을 검토할 수 있습니다. 백업을 직접 만들거나 복구하려면 `create_safety_backup`과 `restore_from_backup`을 사용하세요.

기존 파일을 수정하기 전에는 대상 줄을 먼저 읽어서 현재 파일의 줄 번호와 맞는지 확인하세요. 상대 경로로 파일을 찾지 못하면 절대 경로를 쓰거나, 도구가 지원하는 경우 `workspace_path`를 지정하세요.
- **내용 추가 및 줄 삭제:** `append_to_file`은 `file_path` 끝에 `content`를 추가하고(파일이 없으면 생성), `delete_lines`는 `start_line`–`end_line`(양 끝 포함) 범위를 삭제합니다. 두 도구 모두 수정 전에 백업합니다.

### 작업 영역 제한

기본적으로 서버는 프로세스 사용자가 접근할 수 있는 모든 경로를 읽고 쓸 수 있습니다. 특정 디렉토리 트리 안으로 모든 도구를 제한하려면 `FULLCONTEXT_MCP_ROOT` 환경 변수를 설정하거나 서버 실행 시 `--root <path>`(`--root=<path>`)를 전달하세요. 루트 밖의 경로와 glob 패턴은 거부되며, 백업은 `<root>/.fullcontextmcp_backup`에 저장됩니다.

## 로컬 개발

```bash
git clone https://github.com/lukehemmin/fullcontextinput_mcp.git
cd fullcontextinput_mcp
npm install
npm run dev
```

로컬 코드를 전역 명령으로 설치하려면 저장소 루트에서 `npm install -g .`을 실행하세요.

## 라이선스

[MIT](LICENSE)
