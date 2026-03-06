import { useState, useEffect, useCallback, useRef } from "react";
import { Sidebar } from "./Sidebar.tsx";
import { DetailPanel } from "./DetailPanel.tsx";
import { SplitConversationView } from "./SplitConversationView.tsx";
import { CardsView } from "./CardsView.tsx";
import type { CardsViewHandle } from "./CardsView.tsx";
import type { LogEntry } from "./types.ts";

type SourceType = "sessions" | "jsonl";
type ViewTab = "cards" | "conversation" | "raw";

export function App() {
  const [sourceType, setSourceType] = useState<SourceType>("sessions");
  const [viewTab, setViewTab] = useState<ViewTab>("cards");
  const [sessions, setSessions] = useState<string[]>([]);
  const [jsonlFiles, setJsonlFiles] = useState<string[]>([]);
  const [selectedSource, setSelectedSource] = useState<string>("");
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [selectedEntry, setSelectedEntry] = useState<LogEntry | null>(null);
  const [loading, setLoading] = useState(false);
  const [urlFilter, setUrlFilter] = useState("");
  const [messagesOnly, setMessagesOnly] = useState(false);
  const mainRef = useRef<HTMLDivElement>(null);
  const cardsRef = useRef<CardsViewHandle>(null);
  const [cardsReady, setCardsReady] = useState(0);

  // Fetch session and JSONL file lists (silently ignore errors from polling)
  const refreshSources = useCallback(() => {
    fetch("/api/sessions")
      .then((r) => r.json())
      .then(setSessions)
      .catch(() => {});
    fetch("/api/jsonl")
      .then((r) => r.json())
      .then(setJsonlFiles)
      .catch(() => {});
  }, []);

  // Load on mount + poll every 30s for new sessions
  useEffect(() => {
    refreshSources();
    const id = setInterval(refreshSources, 30000);
    return () => clearInterval(id);
  }, [refreshSources]);

  // Auto-select first source when list loads or source type changes
  useEffect(() => {
    const list = sourceType === "sessions" ? sessions : jsonlFiles;
    if (list.length > 0 && !selectedSource) {
      setSelectedSource(list[0]);
    }
  }, [sessions, jsonlFiles, sourceType]); // deliberately exclude selectedSource

  // Load entries when source changes
  useEffect(() => {
    if (!selectedSource) return;
    setLoading(true);
    setSelectedEntry(null);

    const controller = new AbortController();

    if (sourceType === "sessions") {
      fetch(`/api/sessions/${selectedSource}`, { signal: controller.signal })
        .then((r) => r.json())
        .then((data) => {
          setEntries(data);
          setLoading(false);
        })
        .catch((e) => { if (e.name !== "AbortError") setLoading(false); });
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
        .catch((e) => { if (e.name !== "AbortError") setLoading(false); });
    }

    return () => controller.abort();
  }, [selectedSource, sourceType, messagesOnly]);

  const handleSourceTypeChange = useCallback((type: SourceType) => {
    setSourceType(type);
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
            name="sourceType"
            value={sourceType}
            onChange={(e) => handleSourceTypeChange(e.target.value as SourceType)}
          >
            <option value="sessions">Sessions</option>
            <option value="jsonl">JSONL Files</option>
          </select>

          <select
            name="selectedSource"
            value={selectedSource}
            onChange={(e) => handleSourceChange(e.target.value)}
          >
            {sourceType === "sessions"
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
            name="urlFilter"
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

          <span
            className="filter-tag"
            onClick={refreshSources}
            title="Refresh session list"
          >
            Refresh
          </span>
        </div>
      </header>

      {/* View tabs */}
      <div className="view-tabs">
        {(["cards", "conversation", "raw"] as ViewTab[]).map((tab) => (
          <button
            key={tab}
            className={`view-tab ${viewTab === tab ? "active" : ""}`}
            onClick={() => setViewTab(tab)}
          >
            {tab === "cards" ? "Cards" : tab === "conversation" ? "Conversation" : "Raw Inspector"}
          </button>
        ))}
        <span style={{ marginLeft: "auto", display: "flex", gap: 4, alignItems: "center" }}>
          {viewTab === "cards" && (
            <button
              className="view-tab"
              style={{ fontSize: 11 }}
              onClick={() => {
                cardsRef.current?.toggleAll();
                setCardsReady((n) => n + 1);
              }}
            >
              {cardsRef.current?.allExpanded ? "Collapse All" : "Expand All"}
            </button>
          )}
          <button
            className="view-tab"
            style={{ fontSize: 11 }}
            onClick={() => {
              const main = mainRef.current;
              if (!main) return;
              for (const el of main.querySelectorAll("*")) {
                const h = el as HTMLElement;
                if (h.scrollHeight > h.clientHeight + 10) h.scrollTop = 0;
              }
            }}
          >
            Top
          </button>
          <button
            className="view-tab"
            style={{ fontSize: 11 }}
            onClick={() => {
              const main = mainRef.current;
              if (!main) return;
              for (const el of main.querySelectorAll("*")) {
                const h = el as HTMLElement;
                if (h.scrollHeight > h.clientHeight + 10) h.scrollTop = h.scrollHeight;
              }
            }}
          >
            Bottom
          </button>
        </span>
      </div>

      <div className="main" ref={mainRef}>
        {loading && (
          <div className="loading-overlay">
            <div className="loading-spinner" />
            Loading session data...
          </div>
        )}
        {viewTab === "cards" && (
          <CardsView
            ref={(handle) => {
              (cardsRef as any).current = handle;
              // Trigger re-render so tab bar picks up the ref
              if (handle && !cardsReady) setCardsReady((n) => n + 1);
            }}
            entries={entries}
          />
        )}
        {viewTab === "conversation" && (
          <SplitConversationView entries={entries} />
        )}
        {viewTab === "raw" && (
          <>
            <Sidebar
              entries={filteredEntries}
              selectedEntry={selectedEntry}
              onSelect={setSelectedEntry}
              loading={loading}
            />
            <DetailPanel entry={selectedEntry} pair={selectedEntry ? findPair(selectedEntry) : null} />
          </>
        )}
      </div>
    </div>
  );
}
