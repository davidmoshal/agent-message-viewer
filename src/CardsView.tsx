import { useState } from "react";
import type { LogEntry, Message, ContentBlock } from "./types.ts";

interface CardData {
  type: "user" | "assistant" | "system" | "tool_use" | "tool_result" | "thinking";
  text: string;
  meta?: string;
  toolName?: string;
  toolInput?: string;
  expandable?: boolean;
  timestamp?: string;
  model?: string;
  tokens?: { input: number; output: number };
}

function extractCards(entries: LogEntry[]): CardData[] {
  const cards: CardData[] = [];

  const requests = entries.filter(
    (e) => e.type === "request" && e.url?.includes("/v1/messages") && !e.url?.includes("count_tokens"),
  );
  const responseByReqId = new Map<string, LogEntry>();
  for (const e of entries) {
    if (e.type === "response" && e.request_id) {
      responseByReqId.set(e.request_id, e);
    }
  }

  for (const req of requests) {
    const body = req.body as Record<string, unknown>;
    const messages = (body?.messages || []) as Message[];
    const model = (body?.model as string) || "unknown";
    const response = req.id ? responseByReqId.get(req.id) || null : null;
    const resBody = response?.body as Record<string, unknown> | null;
    const usage = resBody?.usage as Record<string, number> | undefined;
    const assistantContent = resBody?.content as ContentBlock[] | undefined;

    // Only show the LAST user message (the new one in this turn), not all accumulated history
    const userMessages = messages.filter((m) => m.role === "user");
    const lastUserMsg = userMessages[userMessages.length - 1];
    if (lastUserMsg) {
      if (typeof lastUserMsg.content === "string") {
        cards.push({
          type: "user",
          text: lastUserMsg.content,
          timestamp: req.timestamp,
        });
      } else if (Array.isArray(lastUserMsg.content)) {
        for (const block of lastUserMsg.content as ContentBlock[]) {
          if (block.type === "text") {
            cards.push({
              type: "user",
              text: block.text || "",
              timestamp: req.timestamp,
            });
          } else if (block.type === "tool_result") {
            const txt = typeof block.content === "string"
              ? block.content
              : JSON.stringify(block.content, null, 2);
            cards.push({
              type: "tool_result",
              text: txt || "",
              toolName: block.id || "tool_result",
              expandable: true,
            });
          }
        }
      }
    }

    // Extract assistant response content
    if (assistantContent && Array.isArray(assistantContent)) {
      for (const block of assistantContent) {
        if (block.type === "thinking") {
          cards.push({
            type: "thinking",
            text: block.thinking || "",
            expandable: true,
          });
        } else if (block.type === "text") {
          cards.push({
            type: "assistant",
            text: block.text || "",
            model,
            tokens: usage
              ? { input: usage.input_tokens || 0, output: usage.output_tokens || 0 }
              : undefined,
          });
        } else if (block.type === "tool_use") {
          cards.push({
            type: "tool_use",
            text: JSON.stringify(block.input, null, 2),
            toolName: block.name || "unknown",
            expandable: true,
          });
        }
      }
    }
  }

  return cards;
}

const cardStyles: Record<string, { border: string; icon: string; label: string; headerBg: string }> = {
  user: { border: "var(--accent)", icon: "👤", label: "User", headerBg: "rgba(88, 166, 255, 0.1)" },
  assistant: { border: "var(--green)", icon: "🤖", label: "Claude", headerBg: "rgba(63, 185, 80, 0.1)" },
  system: { border: "var(--orange)", icon: "⚙️", label: "System", headerBg: "rgba(210, 153, 34, 0.1)" },
  tool_use: { border: "var(--purple)", icon: "🔧", label: "Tool Call", headerBg: "rgba(188, 140, 255, 0.1)" },
  tool_result: { border: "var(--purple)", icon: "📋", label: "Tool Result", headerBg: "rgba(188, 140, 255, 0.1)" },
  thinking: { border: "var(--orange)", icon: "💭", label: "Thinking", headerBg: "rgba(210, 153, 34, 0.08)" },
};

function Card({ card, expanded, onToggle }: { card: CardData; expanded: boolean; onToggle: () => void }) {
  const style = cardStyles[card.type] || cardStyles.user;
  const isLong = card.text.length > 500;
  const shouldCollapse = card.expandable || isLong;
  const showFull = expanded || !shouldCollapse;

  return (
    <div
      style={{
        border: `1px solid ${style.border}`,
        borderRadius: 10,
        overflow: "hidden",
        marginBottom: 12,
        borderLeft: `4px solid ${style.border}`,
      }}
    >
      {/* Card header */}
      <div
        style={{
          padding: "8px 14px",
          background: style.headerBg,
          display: "flex",
          alignItems: "center",
          gap: 8,
          fontSize: 12,
          fontWeight: 600,
        }}
      >
        <span>{style.icon}</span>
        <span>{style.label}</span>
        {card.toolName && (
          <span style={{ color: "var(--purple)", fontFamily: "monospace" }}>
            {card.toolName}
          </span>
        )}
        {card.model && (
          <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>
            {card.model}
          </span>
        )}
        <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
          {card.tokens && (
            <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>
              {card.tokens.input} in / {card.tokens.output} out
            </span>
          )}
          {card.timestamp && (
            <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>
              {new Date(card.timestamp).toLocaleTimeString()}
            </span>
          )}
          {shouldCollapse && (
            <span
              onClick={onToggle}
              style={{
                color: "var(--accent)",
                cursor: "pointer",
                userSelect: "none",
                fontSize: 11,
                fontWeight: 400,
                padding: "2px 6px",
                borderRadius: 4,
                background: "rgba(88, 166, 255, 0.1)",
              }}
            >
              {expanded ? "▲ Collapse" : "▼ Expand"}
            </span>
          )}
        </span>
      </div>

      {/* Card body */}
      <div
        style={{
          padding: "12px 14px",
          fontSize: 13,
          lineHeight: 1.6,
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
          maxHeight: showFull ? "none" : 150,
          overflow: "hidden",
          position: "relative",
        }}
      >
        {card.text}
        {!showFull && (
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              height: 60,
              background: "linear-gradient(transparent, var(--bg))",
            }}
          />
        )}
      </div>
    </div>
  );
}

interface CardsViewProps {
  entries: LogEntry[];
}

export function CardsView({ entries }: CardsViewProps) {
  const cards = extractCards(entries);
  const [expandedSet, setExpandedSet] = useState<Set<number>>(new Set());

  const collapsibleIndices = cards
    .map((card, i) => ({ card, i }))
    .filter(({ card }) => card.expandable || card.text.length > 500)
    .map(({ i }) => i);

  const allExpanded = collapsibleIndices.length > 0 && collapsibleIndices.every((i) => expandedSet.has(i));

  function toggleAll() {
    if (allExpanded) {
      setExpandedSet(new Set());
    } else {
      setExpandedSet(new Set(collapsibleIndices));
    }
  }

  function toggleCard(index: number) {
    setExpandedSet((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }

  if (cards.length === 0) {
    return (
      <div className="detail-empty" style={{ height: "100%" }}>
        No /v1/messages conversations found in this data source.
        <br />
        Try selecting a different session or JSONL file.
      </div>
    );
  }

  return (
    <div style={{ overflowY: "auto", height: "100%", padding: 20, maxWidth: 900, margin: "0 auto" }}>
      <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 16, display: "flex", alignItems: "center", gap: 12 }}>
        <span>
          {cards.length} message cards from {entries.filter((e) => e.url?.includes("/v1/messages") && !e.url?.includes("count_tokens") && e.type === "request").length} API calls
        </span>
        {collapsibleIndices.length > 0 && (
          <button
            onClick={toggleAll}
            style={{
              background: "var(--bg-tertiary)",
              color: "var(--accent)",
              border: "1px solid var(--border)",
              borderRadius: 4,
              padding: "3px 10px",
              fontSize: 11,
              cursor: "pointer",
              fontWeight: 500,
            }}
          >
            {allExpanded ? "Collapse All" : "Expand All"}
          </button>
        )}
      </div>
      {cards.map((card, i) => (
        <Card
          key={i}
          card={card}
          expanded={expandedSet.has(i)}
          onToggle={() => toggleCard(i)}
        />
      ))}
    </div>
  );
}
