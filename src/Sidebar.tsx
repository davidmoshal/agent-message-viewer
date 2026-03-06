import type { LogEntry } from "./types.ts";

function shortenUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname + u.search;
  } catch {
    return url;
  }
}

function formatTime(timestamp: string): string {
  try {
    const d = new Date(timestamp);
    return d.toLocaleTimeString();
  } catch {
    return timestamp;
  }
}

interface SidebarProps {
  entries: LogEntry[];
  selectedEntry: LogEntry | null;
  onSelect: (entry: LogEntry) => void;
  loading: boolean;
}

export function Sidebar({ entries, selectedEntry, onSelect, loading }: SidebarProps) {
  if (loading) {
    return (
      <div className="sidebar">
        <div className="loading">Loading...</div>
      </div>
    );
  }

  return (
    <div className="sidebar">
      <div className="stats">
        {entries.length} entries
        {" | "}
        {entries.filter((e) => e.type === "request").length} requests
        {" | "}
        {entries.filter((e) => e.type === "response").length} responses
      </div>
      {entries.map((entry, i) => {
        const isSelected = selectedEntry === entry;
        const isRequest = entry.type === "request";
        const isMessages = entry.url?.includes("/v1/messages");

        return (
          <div
            key={`${entry.id || entry.request_id}-${i}`}
            className={`message-item ${isSelected ? "selected" : ""}`}
            onClick={() => onSelect(entry)}
          >
            <div>
              {isRequest ? (
                <span className={`method-badge ${entry.method || ""}`}>
                  {entry.method}
                </span>
              ) : (
                <>
                  <span className="method-badge response">RES</span>
                  <span
                    className={`status-code ${
                      entry.status_code && entry.status_code < 400 ? "ok" : "error"
                    }`}
                  >
                    {entry.status_code}
                  </span>
                </>
              )}
              {isMessages && (
                <span
                  style={{
                    fontSize: 10,
                    color: "#d29922",
                    fontWeight: 600,
                    marginLeft: 6,
                  }}
                >
                  LLM
                </span>
              )}
            </div>
            <span className="url-text">
              {entry.url ? shortenUrl(entry.url) : "(no url)"}
            </span>
            <span className="timestamp">{formatTime(entry.timestamp)}</span>
          </div>
        );
      })}
    </div>
  );
}
