# Agent Message Viewer

A React UI + Bun server for browsing and inspecting LLM agent messages captured by [llm-interceptor](https://github.com/chouzz/llm-interceptor).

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

### Raw Inspector
HTTP-level view of all captured requests and responses. Sidebar lists entries; detail panel shows Body, Headers, Messages (for LLM calls), and the paired Response.

### Conversation
Split view for LLM API calls. Left pane shows user messages, right pane shows Claude's response. Turn list on the far left lets you navigate between API calls. Shows model name and token usage per turn.

### Cards
Sequential, formatted cards for each message in the conversation. Card types:
- **User** — user prompts (blue)
- **Claude** — assistant responses (green)
- **Tool Call** — tool invocations with name and input (purple)
- **Tool Result** — tool execution output (purple)
- **Thinking** — model thinking blocks, collapsed by default (orange)

## Data Source

Reads from `/Users/davem/Library/Logs/llm-interceptor/`:
- **Sessions** — `session_*/` directories with individual JSON files per request/response
- **JSONL files** — `all_captured_*.jsonl` aggregated logs

Streaming responses (SSE chunks) are automatically reassembled server-side into complete response objects.

## Filtering

- **Source type** — switch between Sessions and JSONL files
- **Source selector** — pick which session or JSONL file to view
- **URL filter** — text filter on request URLs
- **/v1/messages toggle** — show only LLM API calls
