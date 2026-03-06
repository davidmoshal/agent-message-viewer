import { readdir } from "node:fs/promises";
import { join } from "node:path";
import homepage from "./index.html";

const LOG_DIR = "/Users/davem/Library/Logs/llm-interceptor";
const PORT = 3456;

interface LogEntry {
  _session_id: string | null;
  type: string; // request | response | response_chunk | response_meta
  id?: string;
  request_id?: string;
  timestamp: string;
  method?: string;
  url?: string;
  status_code?: number;
  headers: Record<string, string>;
  body: unknown;
  chunk_index?: number;
  content?: unknown;
}

interface ContentBlock {
  type: string;
  text?: string;
  thinking?: string;
  name?: string;
  id?: string;
  input?: unknown;
}

// Reassemble streaming response chunks into a synthetic response entry
function reassembleChunks(allEntries: LogEntry[]): LogEntry[] {
  // Group chunks by request_id
  const chunksByReq = new Map<string, LogEntry[]>();
  const metaByReq = new Map<string, LogEntry>();
  const hasFullResponse = new Set<string>();

  for (const e of allEntries) {
    if (e.type === "response" && e.request_id) {
      hasFullResponse.add(e.request_id);
    }
    if (e.type === "response_chunk" && e.request_id) {
      const list = chunksByReq.get(e.request_id) || [];
      list.push(e);
      chunksByReq.set(e.request_id, list);
    }
    if (e.type === "response_meta" && e.request_id) {
      metaByReq.set(e.request_id, e);
    }
  }

  // Build synthetic responses for requests that only have chunks
  const syntheticResponses: LogEntry[] = [];

  for (const [reqId, chunks] of chunksByReq) {
    if (hasFullResponse.has(reqId)) continue;

    // Sort by chunk_index
    chunks.sort((a, b) => (a.chunk_index || 0) - (b.chunk_index || 0));

    // Reconstruct the response by processing Anthropic SSE events
    let model = "";
    let usage: Record<string, unknown> = {};
    const contentBlocks: ContentBlock[] = [];
    let currentBlockIndex = -1;

    for (const chunk of chunks) {
      const evt = chunk.content as Record<string, unknown> | undefined;
      if (!evt) continue;

      switch (evt.type) {
        case "message_start": {
          const msg = evt.message as Record<string, unknown>;
          if (msg) {
            model = (msg.model as string) || "";
            if (msg.usage) usage = { ...usage, ...(msg.usage as Record<string, unknown>) };
          }
          break;
        }
        case "content_block_start": {
          currentBlockIndex = (evt.index as number) ?? contentBlocks.length;
          const block = evt.content_block as ContentBlock;
          if (block) {
            contentBlocks[currentBlockIndex] = { ...block };
            // Initialize input as empty string for tool_use so partial_json deltas can concatenate
            if (block.type === "tool_use") {
              contentBlocks[currentBlockIndex].input = "";
            }
          }
          break;
        }
        case "content_block_delta": {
          const idx = (evt.index as number) ?? currentBlockIndex;
          const delta = evt.delta as Record<string, unknown>;
          if (delta && contentBlocks[idx]) {
            if (delta.type === "text_delta" && delta.text) {
              contentBlocks[idx].text = (contentBlocks[idx].text || "") + delta.text;
            }
            if (delta.type === "input_json_delta" && delta.partial_json) {
              const existing = contentBlocks[idx].input as string || "";
              contentBlocks[idx].input = existing + delta.partial_json;
            }
            if (delta.type === "thinking_delta" && delta.thinking) {
              contentBlocks[idx].thinking = (contentBlocks[idx].thinking || "") + delta.thinking;
            }
          }
          break;
        }
        case "message_delta": {
          const deltaUsage = (evt as Record<string, unknown>).usage;
          if (deltaUsage) usage = { ...usage, ...(deltaUsage as Record<string, unknown>) };
          break;
        }
      }
    }

    // Parse any JSON input strings for tool_use blocks
    for (const block of contentBlocks) {
      if (block.type === "tool_use" && typeof block.input === "string") {
        try {
          block.input = JSON.parse(block.input);
        } catch {
          // leave as string
        }
      }
    }

    const meta = metaByReq.get(reqId);
    syntheticResponses.push({
      _session_id: chunks[0]._session_id,
      type: "response",
      request_id: reqId,
      timestamp: chunks[chunks.length - 1].timestamp,
      status_code: meta?.status_code || chunks[0].status_code || 200,
      headers: {},
      body: {
        model,
        content: contentBlocks,
        usage,
        _reassembled: true,
      },
    });
  }

  // Filter out chunks and meta, add synthetic responses
  const result = allEntries.filter(
    (e) => e.type !== "response_chunk" && e.type !== "response_meta",
  );
  result.push(...syntheticResponses);

  // Sort by timestamp
  result.sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  return result;
}

async function getSessions(): Promise<string[]> {
  const entries = await readdir(LOG_DIR, { withFileTypes: true });
  const dirSessions = entries
    .filter((e) => e.isDirectory() && e.name.startsWith("session_"))
    .map((e) => e.name);

  // Also scan JSONL files for sessions that don't have directories
  const jsonlFiles = entries
    .filter((e) => e.name.startsWith("all_captured_") && e.name.endsWith(".jsonl"));

  const allSessionIds = new Set(dirSessions);
  for (const f of jsonlFiles) {
    const sessions = await getJsonlSessions(f.name);
    for (const s of sessions) allSessionIds.add(s);
  }

  return [...allSessionIds].sort().reverse();
}

// Track which sessions are in directories vs only in JSONL
async function findSessionSource(sessionId: string): Promise<{ type: "dir" | "jsonl"; jsonlFile?: string }> {
  const dirPath = join(LOG_DIR, sessionId);
  try {
    const files = await readdir(dirPath);
    if (files.length > 0) return { type: "dir" };
  } catch {}

  // Search JSONL files for this session
  const allFiles = await readdir(LOG_DIR);
  const jsonlFiles = allFiles
    .filter((f) => f.startsWith("all_captured_") && f.endsWith(".jsonl"))
    .sort()
    .reverse();

  for (const f of jsonlFiles) {
    const sessions = await getJsonlSessions(f);
    if (sessions.includes(sessionId)) {
      return { type: "jsonl", jsonlFile: f };
    }
  }

  return { type: "dir" }; // fallback
}

function backfillResponseUrls(entries: LogEntry[]): LogEntry[] {
  const requestById = new Map<string, LogEntry>();
  for (const e of entries) {
    if (e.type === "request" && e.id) requestById.set(e.id, e);
  }
  return entries.map((e) => {
    if (e.type === "response" && !e.url && e.request_id) {
      const req = requestById.get(e.request_id);
      if (req) return { ...e, url: req.url, method: req.method };
    }
    return e;
  });
}

async function getSessionMessages(sessionId: string): Promise<LogEntry[]> {
  const dir = join(LOG_DIR, sessionId);
  const files = await readdir(dir);
  const jsonFiles = files.filter((f) => f.endsWith(".json")).sort();

  const messages: LogEntry[] = [];
  for (const file of jsonFiles) {
    const content = await Bun.file(join(dir, file)).json();
    messages.push(content);
  }
  return backfillResponseUrls(reassembleChunks(messages));
}

async function getJsonlFiles(): Promise<string[]> {
  const entries = await readdir(LOG_DIR);
  return entries
    .filter((e) => e.startsWith("all_captured_") && e.endsWith(".jsonl"))
    .sort()
    .reverse();
}

// Cache for JSONL session lists (cleared on file size change)
const jsonlSessionCache = new Map<string, { size: number; sessions: string[] }>();

// Get unique session IDs from a JSONL file
async function getJsonlSessions(filename: string): Promise<string[]> {
  const filepath = join(LOG_DIR, filename);
  const file = Bun.file(filepath);
  const size = file.size;

  // Check cache
  const cached = jsonlSessionCache.get(filename);
  if (cached && cached.size === size) return cached.sessions;

  const sessions = new Set<string>();

  if (size <= 50 * 1024 * 1024) {
    // Small file: read all lines
    const text = await file.text();
    for (const line of text.trim().split("\n")) {
      try {
        const d = JSON.parse(line);
        if (d._session_id) sessions.add(d._session_id);
      } catch {}
    }
  } else {
    // Large file: use regex on streamed text to extract session IDs without full JSON parse
    const stream = file.stream();
    const decoder = new TextDecoder();
    let leftover = "";
    const sessionRegex = /"_session_id"\s*:\s*"(session_[^"]+)"/;
    for await (const chunk of stream) {
      leftover += decoder.decode(chunk, { stream: true });
      const lines = leftover.split("\n");
      leftover = lines.pop() || "";
      for (const line of lines) {
        const match = sessionRegex.exec(line);
        if (match) sessions.add(match[1]);
      }
    }
    if (leftover.trim()) {
      const match = sessionRegex.exec(leftover);
      if (match) sessions.add(match[1]);
    }
  }

  const result = [...sessions].sort().reverse();
  jsonlSessionCache.set(filename, { size, sessions: result });
  return result;
}

// Read entries from JSONL filtered by session ID (streams efficiently for large files)
async function getJsonlBySession(
  filename: string,
  sessionId: string,
  limit = 2000,
): Promise<LogEntry[]> {
  const filepath = join(LOG_DIR, filename);
  const file = Bun.file(filepath);
  const size = file.size;

  const entries: LogEntry[] = [];

  if (size <= 50 * 1024 * 1024) {
    // Small file: read all
    const text = await file.text();
    for (const line of text.trim().split("\n")) {
      try {
        const d = JSON.parse(line) as LogEntry;
        if (d._session_id === sessionId) entries.push(d);
      } catch {}
    }
  } else {
    // Large file: stream line by line
    const stream = file.stream();
    const decoder = new TextDecoder();
    let leftover = "";
    for await (const chunk of stream) {
      leftover += decoder.decode(chunk, { stream: true });
      const lines = leftover.split("\n");
      leftover = lines.pop() || "";
      for (const line of lines) {
        if (!line.trim()) continue;
        // Quick check before full parse
        if (!line.includes(sessionId)) continue;
        try {
          const d = JSON.parse(line) as LogEntry;
          if (d._session_id === sessionId) entries.push(d);
        } catch {}
      }
      if (entries.length > limit * 10) break; // safety limit
    }
  }

  return backfillResponseUrls(reassembleChunks(entries)).slice(0, limit);
}

async function getJsonlEntries(
  filename: string,
  offset = 0,
  limit = 100,
  urlFilter?: string,
): Promise<{ entries: LogEntry[]; total: number }> {
  const filepath = join(LOG_DIR, filename);
  const file = Bun.file(filepath);

  // Refuse to load files > 50MB without session filter
  if (file.size > 50 * 1024 * 1024) {
    return {
      entries: [],
      total: 0,
    };
  }

  const text = await file.text();
  const lines = text.trim().split("\n");

  let parsed = backfillResponseUrls(
    reassembleChunks(lines.map((line) => JSON.parse(line) as LogEntry)),
  );

  if (urlFilter) {
    parsed = parsed.filter((e) => e.url?.includes(urlFilter));
  }

  const total = parsed.length;
  const entries = parsed.slice(offset, offset + limit);
  return { entries, total };
}

const server = Bun.serve({
  port: PORT,
  routes: {
    "/": homepage,
  },
  async fetch(req) {
    const url = new URL(req.url);
    const path = url.pathname;

    // API routes
    if (path === "/api/sessions") {
      const sessions = await getSessions();
      return Response.json(sessions);
    }

    if (path.startsWith("/api/sessions/")) {
      const sessionId = path.split("/api/sessions/")[1];
      if (!sessionId || sessionId.includes("..")) {
        return Response.json({ error: "Invalid session" }, { status: 400 });
      }
      const source = await findSessionSource(sessionId);
      if (source.type === "jsonl" && source.jsonlFile) {
        const entries = await getJsonlBySession(source.jsonlFile, sessionId);
        return Response.json(entries);
      }
      const messages = await getSessionMessages(sessionId);
      return Response.json(messages);
    }

    if (path === "/api/jsonl") {
      const files = await getJsonlFiles();
      return Response.json(files);
    }

    // Get sessions within a JSONL file
    if (path.match(/^\/api\/jsonl\/[^/]+\/sessions$/)) {
      const filename = path.split("/api/jsonl/")[1].replace("/sessions", "");
      if (!filename || filename.includes("..")) {
        return Response.json({ error: "Invalid filename" }, { status: 400 });
      }
      const sessions = await getJsonlSessions(filename);
      return Response.json(sessions);
    }

    // Get entries from a JSONL file filtered by session
    if (path.match(/^\/api\/jsonl\/[^/]+\/session\/[^/]+$/)) {
      const parts = path.split("/api/jsonl/")[1].split("/session/");
      const filename = parts[0];
      const sessionId = parts[1];
      if (!filename || filename.includes("..") || !sessionId) {
        return Response.json({ error: "Invalid request" }, { status: 400 });
      }
      const limit = parseInt(url.searchParams.get("limit") || "2000");
      const entries = await getJsonlBySession(filename, sessionId, limit);
      return Response.json(entries);
    }

    if (path.startsWith("/api/jsonl/")) {
      const filename = path.split("/api/jsonl/")[1];
      if (!filename || filename.includes("..")) {
        return Response.json({ error: "Invalid filename" }, { status: 400 });
      }
      const offset = parseInt(url.searchParams.get("offset") || "0");
      const limit = parseInt(url.searchParams.get("limit") || "100");
      const urlFilter = url.searchParams.get("url") || undefined;
      const result = await getJsonlEntries(filename, offset, limit, urlFilter);
      return Response.json(result);
    }

    return Response.json({ error: "Not found" }, { status: 404 });
  },
});

console.log(`Agent Message Viewer running at http://localhost:${server.port}`);
