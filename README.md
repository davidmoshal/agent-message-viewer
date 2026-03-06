# Agent Message Viewer

A React UI + Bun server for browsing and inspecting LLM agent messages captured by [llm-interceptor](https://github.com/chouzz/llm-interceptor).

## Purpose

Understand how AI coding agents (Claude Code, Cursor, Gemini) communicate with LLM APIs. Inspect the full conversation flow: prompts, responses, tool calls, caching behavior, and compaction effects.

## Setup

```sh
bun install
bun run dev
```

Open http://localhost:3456

## Scripts

| Command | Description |
|---------|-------------|
| `bun run dev` | Dev server with hot module reloading |
| `bun run server` | Production server |
| `bun run start` | Alias for production server |

## Views

### Cards (Default)
Sequential cards showing the conversation flow. Each card represents one content block with type badges and role-based coloring:
- **User** messages (blue)
- **Assistant** responses (green)
- **Tool Use** — tool invocations with name and structured input (purple)
- **Tool Result** — tool execution results with error indicators (purple)
- **Thinking** — model reasoning, collapsed by default (orange)
- **Image** — image block indicators with media type info

Features: Expand/Collapse All, token usage with cache info display, scroll Top/Bottom buttons.

### Conversation
Split view for LLM API calls:
- Left column: User messages
- Right column: Claude responses
- Turn list sidebar for navigation
- HR separators between turns
- Model name and token usage per turn

### Raw Inspector
HTTP-level debugging view:
- Sidebar listing all entries with method badges (POST/GET/response)
- Detail panel with tabs: Body (Tree/Raw JSON toggle), Headers, Messages, Response
- Linked request/response pairs

## Data Source

Reads from `/Users/davem/Library/Logs/llm-interceptor/`:
- **Session directories** — `session_*/` with individual JSON files per request/response
- **JSONL files** — `all_captured_*.jsonl` aggregated logs (can be 1GB+)

Sessions are discovered from both directory names and JSONL file contents. Large JSONL files are streamed efficiently.

### SSE Chunk Reassembly
Streaming LLM responses arrive as individual `response_chunk` entries. The server automatically reassembles these into complete response objects with full content blocks.

## Filtering

- **Source type** — switch between Sessions and JSONL files
- **Source selector** — pick which session or file to view
- **URL filter** — text filter on request URLs
- **/v1/messages toggle** — show only LLM API calls

## Key Insight

The Anthropic Messages API is stateless — the full conversation history is sent with every request. This means each request contains all previous messages. The Cards view shows only the last user message per turn to avoid redundancy.

## Documentation

- `docs/01.requirements.md` — Project requirements and data format
- `docs/02.spec.md` — Anthropic Messages API specification
- `docs/03.questions-and-answers.md` — Q&A about LLM agent communication
- `docs/04.system-design.md` — System architecture and design

## Tech Stack

- **Runtime**: [Bun](https://bun.sh)
- **Server**: `Bun.serve()` with HTML imports (auto-bundles TSX/CSS)
- **Frontend**: React (TSX)
- **JSON Viewer**: react-json-view-lite
- **Styling**: CSS custom properties (GitHub-dark theme)
