import { useState } from "react";
import { ConversationView } from "./ConversationView.tsx";
import type { LogEntry, Message } from "./types.ts";

interface DetailPanelProps {
  entry: LogEntry | null;
  pair: LogEntry | null;
}

type Tab = "body" | "headers" | "messages" | "pair";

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

      {currentTab === "body" && (
        <div className="json-view">{JSON.stringify(entry.body, null, 2)}</div>
      )}

      {currentTab === "headers" && (
        <div className="json-view">{JSON.stringify(entry.headers, null, 2)}</div>
      )}

      {currentTab === "messages" && hasMessages && (
        <ConversationView messages={messages} />
      )}

      {currentTab === "messages" && hasResponseContent && !hasMessages && (
        <ConversationView
          messages={[{ role: "assistant", content: responseContent as any }]}
        />
      )}

      {currentTab === "pair" && pair && (
        <div className="json-view">{JSON.stringify(pair.body, null, 2)}</div>
      )}
    </div>
  );
}
