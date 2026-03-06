import { readdir } from "node:fs/promises";
import { join } from "node:path";
import homepage from "./index.html";

const LOG_DIR = "/Users/davem/Library/Logs/llm-interceptor";
const PORT = 3456;

interface LogEntry {
  _session_id: string | null;
  type: "request" | "response";
  id?: string;
  request_id?: string;
  timestamp: string;
  method?: string;
  url?: string;
  status_code?: number;
  headers: Record<string, string>;
  body: unknown;
}

async function getSessions(): Promise<string[]> {
  const entries = await readdir(LOG_DIR, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && e.name.startsWith("session_"))
    .map((e) => e.name)
    .sort()
    .reverse();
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
  return backfillResponseUrls(messages);
}

async function getJsonlFiles(): Promise<string[]> {
  const entries = await readdir(LOG_DIR);
  return entries
    .filter((e) => e.startsWith("all_captured_") && e.endsWith(".jsonl"))
    .sort()
    .reverse();
}

async function getJsonlEntries(
  filename: string,
  offset = 0,
  limit = 100,
  urlFilter?: string,
): Promise<{ entries: LogEntry[]; total: number }> {
  const filepath = join(LOG_DIR, filename);
  const text = await Bun.file(filepath).text();
  const lines = text.trim().split("\n");

  let parsed = backfillResponseUrls(
    lines.map((line) => JSON.parse(line) as LogEntry),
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
      const messages = await getSessionMessages(sessionId);
      return Response.json(messages);
    }

    if (path === "/api/jsonl") {
      const files = await getJsonlFiles();
      return Response.json(files);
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
