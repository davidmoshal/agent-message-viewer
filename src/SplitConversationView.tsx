import { useState } from "react";
import type { LogEntry, Message, ContentBlock } from "./types.ts";

function extractText(content: string | ContentBlock[]): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return JSON.stringify(content);
  return content
    .map((block) => {
      if (block.type === "text") return block.text || "";
      if (block.type === "thinking") return `[thinking: ${(block.thinking || "").slice(0, 100)}...]`;
      if (block.type === "tool_use") return `[tool: ${block.name}]`;
      if (block.type === "tool_result") {
        const txt = typeof block.content === "string" ? block.content : JSON.stringify(block.content);
        return `[tool_result: ${txt?.slice(0, 100)}...]`;
      }
      return JSON.stringify(block);
    })
    .join("\n");
}

interface ConversationTurn {
  request: LogEntry;
  response: LogEntry | null;
  userMessages: Message[];
  assistantContent: ContentBlock[] | string | null;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

function buildTurns(entries: LogEntry[]): ConversationTurn[] {
  const requests = entries.filter(
    (e) => e.type === "request" && e.url?.includes("/v1/messages") && !e.url?.includes("count_tokens"),
  );
  const responseByReqId = new Map<string, LogEntry>();
  for (const e of entries) {
    if (e.type === "response" && e.request_id) {
      responseByReqId.set(e.request_id, e);
    }
  }

  return requests.map((req) => {
    const body = req.body as Record<string, unknown>;
    const messages = (body?.messages || []) as Message[];
    const response = req.id ? responseByReqId.get(req.id) || null : null;
    const resBody = response?.body as Record<string, unknown> | null;
    const assistantContent = (resBody?.content as ContentBlock[] | null) || null;
    const usage = resBody?.usage as Record<string, number> | undefined;

    return {
      request: req,
      response,
      userMessages: messages.filter((m) => m.role === "user"),
      assistantContent,
      model: (body?.model as string) || (resBody?.model as string) || "unknown",
      inputTokens: usage?.input_tokens || 0,
      outputTokens: usage?.output_tokens || 0,
    };
  });
}

function ThinkingBlock({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="thinking-block" style={{ marginBottom: 8 }}>
      <span className="thinking-toggle" onClick={() => setExpanded(!expanded)}>
        {expanded ? "▼ Thinking" : "▶ Thinking (click to expand)"}
      </span>
      {expanded && <div style={{ marginTop: 6, whiteSpace: "pre-wrap" }}>{text}</div>}
    </div>
  );
}

function ContentRenderer({ content }: { content: string | ContentBlock[] | null }) {
  if (!content) return <span style={{ color: "var(--text-muted)" }}>(no response)</span>;
  if (typeof content === "string") return <div style={{ whiteSpace: "pre-wrap" }}>{content}</div>;

  return (
    <>
      {content.map((block, i) => {
        if (block.type === "thinking") {
          return <ThinkingBlock key={i} text={block.thinking || ""} />;
        }
        if (block.type === "text") {
          return (
            <div key={i} style={{ whiteSpace: "pre-wrap", marginBottom: 8 }}>
              {block.text}
            </div>
          );
        }
        if (block.type === "tool_use") {
          return (
            <div key={i} className="content-block tool-use" style={{ marginBottom: 8 }}>
              <div className="tool-name">Tool: {block.name}</div>
              <div className="tool-input">{JSON.stringify(block.input, null, 2)}</div>
            </div>
          );
        }
        return (
          <div key={i} style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>
            {JSON.stringify(block, null, 2)}
          </div>
        );
      })}
    </>
  );
}

interface SplitConversationViewProps {
  entries: LogEntry[];
}

export function SplitConversationView({ entries }: SplitConversationViewProps) {
  const turns = buildTurns(entries);
  const [selectedTurn, setSelectedTurn] = useState<number>(0);

  if (turns.length === 0) {
    return (
      <div className="detail-empty" style={{ height: "100%" }}>
        No /v1/messages conversations found in this data source.
        <br />
        Try selecting a different session or JSONL file.
      </div>
    );
  }

  const turn = turns[selectedTurn];

  return (
    <div style={{ display: "flex", height: "100%", overflow: "hidden" }}>
      {/* Turn list */}
      <div
        style={{
          width: 200,
          borderRight: "1px solid var(--border)",
          overflowY: "auto",
          flexShrink: 0,
          background: "var(--bg-secondary)",
        }}
      >
        <div className="stats">{turns.length} API calls</div>
        {turns.map((t, i) => (
          <div
            key={i}
            className={`message-item ${i === selectedTurn ? "selected" : ""}`}
            onClick={() => setSelectedTurn(i)}
          >
            <div style={{ fontSize: 12, fontWeight: 600 }}>Turn {i + 1}</div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
              {t.model}
            </div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
              {t.userMessages.length} user msg{t.userMessages.length !== 1 ? "s" : ""}
              {t.inputTokens > 0 && ` · ${t.inputTokens} in`}
              {t.outputTokens > 0 && ` · ${t.outputTokens} out`}
            </div>
          </div>
        ))}
      </div>

      {/* Split panes */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
        {/* User side */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: 16,
            borderRight: "1px solid var(--border)",
          }}
        >
          <h3 style={{ fontSize: 13, color: "var(--accent)", marginBottom: 12 }}>
            User Messages ({turn.userMessages.length})
          </h3>
          {turn.userMessages.map((msg, i) => (
            <div
              key={i}
              style={{
                background: "var(--bg-secondary)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: 12,
                marginBottom: 12,
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
                fontSize: 13,
                lineHeight: 1.6,
              }}
            >
              {typeof msg.content === "string" ? (
                msg.content
              ) : (
                <ContentRenderer content={msg.content as ContentBlock[]} />
              )}
            </div>
          ))}
        </div>

        {/* Claude side */}
        <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
          <h3 style={{ fontSize: 13, color: "var(--green)", marginBottom: 12 }}>
            Claude Response
            {turn.response && (
              <span style={{ color: "var(--text-muted)", fontWeight: 400, fontSize: 11, marginLeft: 8 }}>
                {turn.outputTokens > 0 && `${turn.outputTokens} tokens`}
              </span>
            )}
          </h3>
          <div
            style={{
              background: "var(--bg-secondary)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: 12,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              fontSize: 13,
              lineHeight: 1.6,
            }}
          >
            <ContentRenderer content={turn.assistantContent} />
          </div>
        </div>
      </div>
    </div>
  );
}
