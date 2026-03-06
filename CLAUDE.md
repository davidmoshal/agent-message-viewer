# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Agent Message Viewer: a React UI + Bun server for browsing and inspecting LLM agent messages captured by [llm-interceptor](https://github.com/chouzz/llm-interceptor).

## Tooling

- **Runtime & package manager:** Bun (not Node.js, not npm/yarn/pnpm)
- **Server:** `Bun.serve()` with HTML imports (not Express, not Vite)
- **Frontend:** React via Bun's HTML import bundling (TSX, direct CSS imports)
- **Testing:** `bun test` (built-in, not Jest/Vitest)
- **No dotenv** — Bun loads `.env` automatically

## Commands

```sh
bun install              # install dependencies
bun --hot ./server.ts    # run dev server with HMR
bun test                 # run all tests
bun test <file>          # run a single test file
```

## Architecture

**Backend** (`server.ts`): Bun.serve() with API routes that read from the llm-interceptor log directory. Serves the React frontend via HTML import.

**Frontend** (`index.html` + `src/`): React SPA that displays sessions and messages. Bundled automatically by Bun from HTML `<script>` tags.

**Data source:** `/Users/davem/Library/Logs/llm-interceptor/`
- `all_captured_*.jsonl` — aggregated JSONL files, one JSON object per line
- `session_*/` — directories with individual `NNN_request_*.json` and `NNN_response_*.json` files
- Each entry has: `_session_id`, `type` (request|response), `id`/`request_id`, `timestamp`, `method`, `url`, `headers`, `body`
- Request/response pairs are linked by `id` (on request) matching `request_id` (on response)
- The most interesting entries are those hitting `/v1/messages` — these contain actual LLM conversations with `body.messages`

## Bun-Specific Patterns

- Use `Bun.file()` over `node:fs` for file reading
- Use `Bun.serve()` route handlers, not Express-style middleware
- HTML files can directly import `.tsx`/`.css` — Bun bundles them
- Use `bun:sqlite` if local persistence is needed
- WebSocket support is built into `Bun.serve()`
