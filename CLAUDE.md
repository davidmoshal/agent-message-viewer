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

**Backend** (`server.ts`): Bun.serve() with `routes` (HTML import) + `fetch` (API routes). Reads from the llm-interceptor log directory. Key server-side processing:
- SSE chunk reassembly: streaming `/v1/messages` responses arrive as `response_chunk` entries which are reassembled into complete response objects with full content blocks
- Response URL backfilling: response entries inherit `url`/`method` from their paired request via `id`/`request_id` matching

**Frontend** (`index.html` + `src/`): React SPA with three view tabs:
- **Raw Inspector** (`Sidebar.tsx` + `DetailPanel.tsx`): HTTP-level view of all entries with Body/Headers/Messages/Response detail tabs
- **Conversation** (`SplitConversationView.tsx`): Split view — turn list, user messages left, Claude responses right
- **Cards** (`CardsView.tsx`): Sequential cards per message type (user, assistant, tool_use, tool_result, thinking) with expand/collapse

**Data source:** `/Users/davem/Library/Logs/llm-interceptor/`
- `all_captured_*.jsonl` — aggregated JSONL files, one JSON object per line
- `session_*/` — directories with individual `NNN_request_*.json` and `NNN_response_*.json` files
- Entry types: `request`, `response`, `response_chunk` (SSE streaming), `response_meta` (latency/chunk count)
- Each entry has: `_session_id`, `type`, `id`/`request_id`, `timestamp`, `method`, `url`, `headers`, `body`
- Request/response pairs are linked by `id` (on request) matching `request_id` (on response)
- The most interesting entries are those hitting `/v1/messages` — these contain actual LLM conversations with `body.messages`

## Bun-Specific Patterns

- Use `Bun.file()` over `node:fs` for file reading
- Use `Bun.serve()` route handlers, not Express-style middleware
- HTML files can directly import `.tsx`/`.css` — Bun bundles them
- Use `bun:sqlite` if local persistence is needed
- WebSocket support is built into `Bun.serve()`
