import { useState, useRef, useEffect } from "react";
import type { LogEntry, Message, ContentBlock } from "./types.ts";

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

function UserMessageContent({ msg }: { msg: Message }) {
  if (typeof msg.content === "string") {
    return <>{msg.content}</>;
  }
  return <ContentRenderer content={msg.content as ContentBlock[]} />;
}

interface SplitConversationViewProps {
  entries: LogEntry[];
}

export function SplitConversationView({ entries }: SplitConversationViewProps) {
  const turns = buildTurns(entries);
  const turnRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const [activeTurn, setActiveTurn] = useState<number>(0);

  // Only extract the LAST user message per turn (new message, not accumulated history)
  function getLastUserMessage(turn: ConversationTurn): Message | null {
    const msgs = turn.userMessages;
    return msgs.length > 0 ? msgs[msgs.length - 1] : null;
  }

  function scrollToTurn(index: number) {
    setActiveTurn(index);
    const el = turnRefs.current.get(index);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  if (turns.length === 0) {
    return (
      <div className="detail-empty" style={{ height: "100%" }}>
        No /v1/messages conversations found in this data source.
        <br />
        Try selecting a different session or JSONL file.
      </div>
    );
  }

  return (
    <div style={{ display: "flex", height: "100%", overflow: "hidden" }}>
      {/* Turn list sidebar */}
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
            className={`message-item ${i === activeTurn ? "selected" : ""}`}
            onClick={() => scrollToTurn(i)}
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

      {/* Scrollable conversation area with two columns */}
      <div style={{ flex: 1, overflowY: "auto", padding: 0 }}>
        {/* Column headers */}
        <div
          style={{
            display: "flex",
            position: "sticky",
            top: 0,
            zIndex: 10,
            background: "var(--bg-secondary)",
            borderBottom: "1px solid var(--border)",
          }}
        >
          <div style={{ flex: 1, padding: "8px 16px", fontSize: 13, fontWeight: 600, color: "var(--accent)" }}>
            User Messages
          </div>
          <div style={{ flex: 1, padding: "8px 16px", fontSize: 13, fontWeight: 600, color: "var(--green)" }}>
            Claude Responses
          </div>
        </div>

        {turns.map((turn, i) => {
          const lastUserMsg = getLastUserMessage(turn);
          return (
            <div
              key={i}
              ref={(el) => { if (el) turnRefs.current.set(i, el); }}
            >
              {/* HR separator before each turn */}
              {i > 0 && (
                <div style={{ padding: "0 16px" }}>
                  <hr
                    style={{
                      border: "none",
                      borderTop: "1px solid var(--border)",
                      margin: "4px 0",
                    }}
                  />
                </div>
              )}

              {/* Turn label */}
              <div
                style={{
                  padding: "8px 16px 4px",
                  fontSize: 11,
                  color: "var(--text-muted)",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span style={{ fontWeight: 600 }}>Turn {i + 1}</span>
                <span>{turn.model}</span>
                {turn.inputTokens > 0 && <span>{turn.inputTokens} in / {turn.outputTokens} out tokens</span>}
              </div>

              {/* Two-column row */}
              <div style={{ display: "flex", minHeight: 60 }}>
                {/* User side */}
                <div
                  style={{
                    flex: 1,
                    padding: "8px 16px 16px",
                    borderRight: "1px solid var(--border)",
                  }}
                >
                  {lastUserMsg ? (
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
                      <UserMessageContent msg={lastUserMsg} />
                    </div>
                  ) : (
                    <div style={{ color: "var(--text-muted)", fontSize: 12, fontStyle: "italic" }}>
                      (no user message)
                    </div>
                  )}
                </div>

                {/* Claude side */}
                <div style={{ flex: 1, padding: "8px 16px 16px" }}>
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
        })}
      </div>
    </div>
  );
}
