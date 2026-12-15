# FullContextInput MCP

**English** | [한국어](README.ko.md)

[![NPM Version](https://img.shields.io/npm/v/fullcontextinput_mcp.svg)](https://www.npmjs.com/package/fullcontextinput_mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Downloads](https://img.shields.io/npm/dm/fullcontextinput_mcp.svg)](https://www.npmjs.com/package/fullcontextinput_mcp)

FullContextInput is a local MCP server that lets coding assistants read source files, gather context across a directory, and edit files. It supports Windows, macOS, and Linux, and requires Node.js 18 or later.

## Install

```bash
npm install -g fullcontextinput_mcp
```

The npm package is named `fullcontextinput_mcp`; the command used by MCP clients is `fullcontextinput-mcp`.

## Connect an MCP client

For **Claude Desktop**, add the entry below to `claude_desktop_config.json`. For **Cursor**, use `.cursor/mcp.json` in your project or `~/.cursor/mcp.json` for a global setup. For **Windsurf**, open its MCP settings and edit `mcp_config.json`. Merge the entry into your existing `mcpServers` object rather than replacing other servers.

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

For **VS Code with GitHub Copilot**, use `.vscode/mcp.json` at the workspace root. VS Code uses the top-level key `servers`:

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

Restart or reload the client after saving the configuration. If the client cannot find the command, use the absolute path to the installed executable.

## Try it

Ask your assistant:

- “Read `@src/components` recursively and summarize how the components fit together.”
- “Find files matching `src/**/*.ts` and list the ones related to routing.”
- “Show lines 15–25 of `main.js`.”
- “Update lines 50–80 of `server.js` and keep a backup.”

## Available tools

| Task | Tools |
| --- | --- |
| Extract file and directory references from a prompt | `analyze_prompt_for_files`, `extract_file_content` |
| Search for files or inspect metadata | `find_files`, `get_file_info`, `read_directory_structure` |
| Read a file in full, by line range, or in chunks | `read_file_content`, `read_file_lines`, `read_file_chunk`, `read_file_smart` |
| Read source files recursively from a directory | `read_directory_context` |
| Create, append, replace, or delete a file or line range | `write_file_complete`, `write_file_diff`, `append_to_file`, `delete_lines` |
| Create and restore backups | `create_safety_backup`, `restore_from_backup` |
| Review changes and check file integrity | `analyze_code_changes`, `validate_code_integrity` |
| Plan an edit and check prerequisites | `suggest_safe_edit_strategy`, `get_ai_safety_guidelines`, `check_prerequisites` |

## Reading files and directories

For an unfamiliar repository, start with `read_directory_structure`. It returns the tree and file metadata **without the contents**. Then call `read_directory_context` on the relevant subdirectory to read source files recursively. The server skips common generated and dependency directories such as `node_modules`, `.git`, `dist`, and `build`. Binary files are not supported.

| `read_directory_context` input | Meaning | Default |
| --- | --- | --- |
| `directory_path` | Directory to read | Required |
| `max_depth` | Maximum traversal depth | `10` |
| `max_files` | Maximum number of files | `50` |
| `max_file_size` | Maximum size per file, in bytes | `51200` |
| `max_total_size` | Combined context size limit, in bytes | `512000` |
| `include_extensions` | File extensions to include | Common source extensions |
| `prioritize_important` | Read important files first | `true` |

For example, these arguments narrow a component review to TypeScript files:

```json
{
  "directory_path": "src/components",
  "max_depth": 3,
  "max_files": 20,
  "include_extensions": [".ts", ".tsx"]
}
```

For individual files, `read_file_content` reads the whole file. Use `read_file_smart` to switch to chunks for larger files, or `read_file_chunk` to request a specific chunk. Both default to 200 lines per chunk and start numbering chunks at `0`. If you already know the relevant lines, use `read_file_lines` with `file_path`, `start_line`, and `end_line`; line numbers start at `1`.

To find files by glob, pass both `pattern` (such as `src/**/*.ts`) and `workspace_path` to `find_files`. To extract paths from a natural-language request, pass `prompt` to `extract_file_content` or `user_prompt` to `analyze_prompt_for_files`. Both accept an optional `workspace_path`.

## Editing files and managing backups

- **Replace a whole file:** `write_file_complete` takes `file_path` and `content`, with optional `encoding` (default `utf8`). It creates missing parent directories and backs up an existing file before overwriting it.
- **Replace part of a file:** `write_file_diff` takes `file_path`, `start_line`, `end_line`, and `new_content`. Both endpoints are included and line numbers start at `1`. Despite the name, it accepts replacement text, not a unified diff. `backup` defaults to `true`.
- **Review or recover:** use `analyze_code_changes` and `validate_code_integrity` to review an edit, or `create_safety_backup` and `restore_from_backup` to manage backups explicitly.

For an existing file, read the target lines before editing so the range matches the current version. If a relative path does not resolve, pass an absolute path or supply `workspace_path` where the tool accepts it.
- **Append or delete lines:** `append_to_file` adds `content` to the end of `file_path` (creating it if missing). `delete_lines` removes the inclusive `start_line`–`end_line` range. Both back up the file first.

### Restricting access to a workspace

By default the server can read and write any path the process user can access. To limit every tool to a single directory tree, set the `FULLCONTEXT_MCP_ROOT` environment variable or pass `--root <path>` (or `--root=<path>`) when starting the server. Paths and glob patterns outside that root are rejected, and backups are stored in `<root>/.fullcontextmcp_backup`.

## Develop locally

```bash
git clone https://github.com/lukehemmin/fullcontextinput_mcp.git
cd fullcontextinput_mcp
npm install
npm run dev
```

To install your local checkout as a global command, run `npm install -g .` from the repository root.

## License

[MIT](LICENSE)
