import { useState } from "react";
import { JsonView, darkStyles } from "react-json-view-lite";
import "react-json-view-lite/dist/index.css";
import { ConversationView } from "./ConversationView.tsx";
import type { LogEntry, Message } from "./types.ts";

interface DetailPanelProps {
  entry: LogEntry | null;
  pair: LogEntry | null;
}

type Tab = "body" | "headers" | "messages" | "pair";

function JsonDisplay({ data }: { data: unknown }) {
  const [mode, setMode] = useState<"tree" | "raw">("tree");

  return (
    <div>
      <div style={{ marginBottom: 8, display: "flex", gap: 4 }}>
        <button
          className={`detail-tab ${mode === "tree" ? "active" : ""}`}
          onClick={() => setMode("tree")}
          style={{ fontSize: 11, padding: "3px 10px" }}
        >
          Tree
        </button>
        <button
          className={`detail-tab ${mode === "raw" ? "active" : ""}`}
          onClick={() => setMode("raw")}
          style={{ fontSize: 11, padding: "3px 10px" }}
        >
          Raw
        </button>
      </div>
      {mode === "raw" ? (
        <div className="json-view">{JSON.stringify(data, null, 2)}</div>
      ) : (
        <div className="json-view json-tree-view">
          <JsonView data={data as object} style={darkStyles} />
        </div>
      )}
    </div>
  );
}

export function DetailPanel({ entry, pair }: DetailPanelProps) {
  const [activeTab, setActiveTab] = useState<Tab>("body");

  if (!entry) {
    return (
      <div className="detail">
        <div className="detail-empty">Select a message to inspect</div>
      </div>
    );
  }

  const body = entry.body as Record<string, unknown> | null;
  const messages = body?.messages as Message[] | undefined;
  const hasMessages = messages && Array.isArray(messages) && messages.length > 0;

  // For response entries, check if body has content array (Anthropic response format)
  const responseContent = body?.content as unknown[] | undefined;
  const hasResponseContent = responseContent && Array.isArray(responseContent);

  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: "body", label: "Body", show: true },
    { id: "headers", label: "Headers", show: true },
    { id: "messages", label: "Messages", show: !!(hasMessages || hasResponseContent) },
    { id: "pair", label: entry.type === "request" ? "Response" : "Request", show: !!pair },
  ];

  // Reset to body if current tab not available
  const currentTab = tabs.find((t) => t.id === activeTab && t.show) ? activeTab : "body";

  return (
    <div className="detail">
      <div className="detail-header">
        <span className={`method-badge ${entry.type === "request" ? entry.method : "response"}`}>
          {entry.type === "request" ? entry.method : `RES ${entry.status_code}`}
        </span>
        <h2>{entry.url || "(no url)"}</h2>
      </div>

      <div className="detail-tabs">
        {tabs
          .filter((t) => t.show)
          .map((tab) => (
            <button
              key={tab.id}
              className={`detail-tab ${currentTab === tab.id ? "active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
      </div>

      {currentTab === "body" && <JsonDisplay data={entry.body} />}

      {currentTab === "headers" && <JsonDisplay data={entry.headers} />}

      {currentTab === "messages" && hasMessages && (
        <ConversationView messages={messages} />
      )}

      {currentTab === "messages" && hasResponseContent && !hasMessages && (
        <ConversationView
          messages={[{ role: "assistant", content: responseContent as any }]}
        />
      )}

      {currentTab === "pair" && pair && <JsonDisplay data={pair.body} />}
    </div>
  );
}
