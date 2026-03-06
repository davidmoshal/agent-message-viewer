import { useState, useEffect, useCallback } from "react";
import { Sidebar } from "./Sidebar.tsx";
import { DetailPanel } from "./DetailPanel.tsx";
import type { LogEntry } from "./types.ts";

type ViewMode = "sessions" | "jsonl";

export function App() {
  const [viewMode, setViewMode] = useState<ViewMode>("sessions");
  const [sessions, setSessions] = useState<string[]>([]);
  const [jsonlFiles, setJsonlFiles] = useState<string[]>([]);
  const [selectedSource, setSelectedSource] = useState<string>("");
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [selectedEntry, setSelectedEntry] = useState<LogEntry | null>(null);
  const [loading, setLoading] = useState(false);
  const [urlFilter, setUrlFilter] = useState("");
  const [messagesOnly, setMessagesOnly] = useState(false);

  // Load sessions and JSONL files on mount
  useEffect(() => {
    fetch("/api/sessions")
      .then((r) => r.json())
      .then(setSessions);
    fetch("/api/jsonl")
      .then((r) => r.json())
      .then(setJsonlFiles);
  }, []);

  // Auto-select first source when list loads or view mode changes
  useEffect(() => {
    const list = viewMode === "sessions" ? sessions : jsonlFiles;
    if (list.length > 0 && !selectedSource) {
      setSelectedSource(list[0]);
    }
  }, [sessions, jsonlFiles, viewMode]); // deliberately exclude selectedSource

  // Load entries when source changes
  useEffect(() => {
    if (!selectedSource) return;
    setLoading(true);
    setSelectedEntry(null);

    const controller = new AbortController();

    if (viewMode === "sessions") {
      fetch(`/api/sessions/${selectedSource}`, { signal: controller.signal })
        .then((r) => r.json())
        .then((data) => {
          setEntries(data);
          setLoading(false);
        })
        .catch((e) => { if (e.name !== "AbortError") throw e; });
    } else {
      const params = new URLSearchParams();
      params.set("limit", "500");
      if (messagesOnly) params.set("url", "/v1/messages");
      fetch(`/api/jsonl/${selectedSource}?${params}`, { signal: controller.signal })
        .then((r) => r.json())
        .then((data) => {
          setEntries(data.entries);
          setLoading(false);
        })
        .catch((e) => { if (e.name !== "AbortError") throw e; });
    }

    return () => controller.abort();
  }, [selectedSource, viewMode, messagesOnly]);

  const handleViewModeChange = useCallback((mode: ViewMode) => {
    setViewMode(mode);
    setSelectedSource("");
    setEntries([]);
    setSelectedEntry(null);
  }, []);

  const handleSourceChange = useCallback((source: string) => {
    setSelectedSource(source);
  }, []);

  const filteredEntries = urlFilter
    ? entries.filter(
        (e) =>
          e.url?.toLowerCase().includes(urlFilter.toLowerCase()) ||
          e.type?.toLowerCase().includes(urlFilter.toLowerCase()),
      )
    : entries;

  // Find linked request/response pair
  const findPair = useCallback(
    (entry: LogEntry): LogEntry | null => {
      if (entry.type === "request") {
        return entries.find((e) => e.type === "response" && e.request_id === entry.id) || null;
      }
      if (entry.type === "response") {
        return entries.find((e) => e.type === "request" && e.id === entry.request_id) || null;
      }
      return null;
    },
    [entries],
  );

  return (
    <div className="app">
      <header className="header">
        <h1>Agent Message Viewer</h1>
        <div className="header-controls">
          <select
            value={viewMode}
            onChange={(e) => handleViewModeChange(e.target.value as ViewMode)}
          >
            <option value="sessions">Sessions</option>
            <option value="jsonl">JSONL Files</option>
          </select>

          <select
            value={selectedSource}
            onChange={(e) => handleSourceChange(e.target.value)}
          >
            {viewMode === "sessions"
              ? sessions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))
              : jsonlFiles.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
          </select>

          <input
            type="text"
            placeholder="Filter by URL..."
            value={urlFilter}
            onChange={(e) => setUrlFilter(e.target.value)}
          />

          <span
            className={`filter-tag ${messagesOnly ? "active" : ""}`}
            onClick={() => setMessagesOnly(!messagesOnly)}
          >
            {messagesOnly ? "/v1/messages only" : "All URLs"}
          </span>
        </div>
      </header>

      <div className="main">
        <Sidebar
          entries={filteredEntries}
          selectedEntry={selectedEntry}
          onSelect={setSelectedEntry}
          loading={loading}
        />
        <DetailPanel entry={selectedEntry} pair={selectedEntry ? findPair(selectedEntry) : null} />
      </div>
    </div>
  );
}
