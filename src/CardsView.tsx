import { useState } from "react";
import type { LogEntry, Message, ContentBlock } from "./types.ts";

interface TokenInfo {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
}

interface CardData {
  type: "user" | "assistant" | "system" | "tool_use" | "tool_result" | "thinking" | "image";
  blockType: string; // the raw content block type for badge display
  role?: "user" | "assistant" | "system";
  text: string;
  meta?: string;
  toolName?: string;
  toolInput?: unknown;
  toolUseId?: string;
  expandable?: boolean;
  timestamp?: string;
  model?: string;
  tokens?: TokenInfo;
  imageInfo?: {
    mediaType?: string;
    width?: number;
    height?: number;
    sourceType?: string;
    dataLength?: number;
  };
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

    const tokenInfo: TokenInfo | undefined = usage
      ? {
          input_tokens: usage.input_tokens || 0,
          output_tokens: usage.output_tokens || 0,
          cache_creation_input_tokens: usage.cache_creation_input_tokens || undefined,
          cache_read_input_tokens: usage.cache_read_input_tokens || undefined,
        }
      : undefined;

    // Only show the LAST user message (the new one in this turn), not all accumulated history
    const userMessages = messages.filter((m) => m.role === "user");
    const lastUserMsg = userMessages[userMessages.length - 1];
    if (lastUserMsg) {
      if (typeof lastUserMsg.content === "string") {
        cards.push({
          type: "user",
          blockType: "text",
          role: "user",
          text: lastUserMsg.content,
          timestamp: req.timestamp,
        });
      } else if (Array.isArray(lastUserMsg.content)) {
        for (const block of lastUserMsg.content as ContentBlock[]) {
          if (block.type === "text") {
            cards.push({
              type: "user",
              blockType: "text",
              role: "user",
              text: block.text || "",
              timestamp: req.timestamp,
            });
          } else if (block.type === "tool_result") {
            const txt = typeof block.content === "string"
              ? block.content
              : JSON.stringify(block.content, null, 2);
            cards.push({
              type: "tool_result",
              blockType: "tool_result",
              role: "user",
              text: txt || "",
              toolUseId: block.tool_use_id || block.id || undefined,
              expandable: true,
            });
          } else if (block.type === "image") {
            cards.push({
              type: "image",
              blockType: "image",
              role: "user",
              text: "",
              timestamp: req.timestamp,
              imageInfo: {
                mediaType: block.source?.media_type,
                width: block.source?.width,
                height: block.source?.height,
                sourceType: block.source?.type,
                dataLength: block.source?.data?.length,
              },
            });
          }
        }
      }
    }

    // Also check for system messages
    const systemMsg = (body?.system as string | undefined);
    if (systemMsg && typeof systemMsg === "string" && cards.length === 0) {
      // Only show system on the first request to avoid repetition
      cards.push({
        type: "system",
        blockType: "text",
        role: "system",
        text: systemMsg,
        timestamp: req.timestamp,
        expandable: true,
      });
    }

    // Extract assistant response content
    if (assistantContent && Array.isArray(assistantContent)) {
      for (const block of assistantContent) {
        if (block.type === "thinking") {
          cards.push({
            type: "thinking",
            blockType: "thinking",
            role: "assistant",
            text: block.thinking || "",
            expandable: true,
          });
        } else if (block.type === "text") {
          cards.push({
            type: "assistant",
            blockType: "text",
            role: "assistant",
            text: block.text || "",
            model,
            tokens: tokenInfo,
          });
        } else if (block.type === "tool_use") {
          cards.push({
            type: "tool_use",
            blockType: "tool_use",
            role: "assistant",
            text: "",
            toolName: block.name || "unknown",
            toolInput: block.input,
            expandable: true,
          });
        } else if (block.type === "image") {
          cards.push({
            type: "image",
            blockType: "image",
            role: "assistant",
            text: "",
            model,
            imageInfo: {
              mediaType: block.source?.media_type,
              width: block.source?.width,
              height: block.source?.height,
              sourceType: block.source?.type,
              dataLength: block.source?.data?.length,
            },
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
  image: { border: "var(--accent)", icon: "🖼️", label: "Image", headerBg: "rgba(88, 166, 255, 0.1)" },
};

const badgeColors: Record<string, string> = {
  text: "var(--green)",
  tool_use: "var(--purple)",
  tool_result: "var(--purple)",
  thinking: "var(--orange)",
  image: "var(--accent)",
};

function Badge({ blockType }: { blockType: string }) {
  const color = badgeColors[blockType] || "var(--text-muted)";
  return (
    <span
      style={{
        display: "inline-block",
        padding: "1px 7px",
        borderRadius: 9,
        fontSize: 10,
        fontWeight: 600,
        color,
        border: `1px solid ${color}`,
        lineHeight: "16px",
        whiteSpace: "nowrap",
      }}
    >
      {blockType}
    </span>
  );
}

function TokenDisplay({ tokens }: { tokens: TokenInfo }) {
  const hasCacheInfo =
    (tokens.cache_creation_input_tokens != null && tokens.cache_creation_input_tokens > 0) ||
    (tokens.cache_read_input_tokens != null && tokens.cache_read_input_tokens > 0);

  if (!hasCacheInfo) {
    return (
      <span style={{ color: "var(--text-muted)", fontWeight: 400, fontSize: 11 }}>
        {tokens.input_tokens.toLocaleString()} in / {tokens.output_tokens.toLocaleString()} out
      </span>
    );
  }

  return (
    <span
      style={{
        display: "inline-flex",
        gap: 4,
        alignItems: "center",
        background: "rgba(255,255,255,0.04)",
        borderRadius: 5,
        padding: "2px 8px",
        fontSize: 10,
        fontFamily: "'SF Mono', 'Fira Code', monospace",
        color: "var(--text-muted)",
        fontWeight: 400,
        lineHeight: "16px",
      }}
    >
      <span title="Input tokens">
        <span style={{ color: "var(--accent)" }}>in:</span> {tokens.input_tokens.toLocaleString()}
      </span>
      <span style={{ opacity: 0.3 }}>|</span>
      <span title="Output tokens">
        <span style={{ color: "var(--green)" }}>out:</span> {tokens.output_tokens.toLocaleString()}
      </span>
      {tokens.cache_creation_input_tokens != null && tokens.cache_creation_input_tokens > 0 && (
        <>
          <span style={{ opacity: 0.3 }}>|</span>
          <span title="Cache creation input tokens">
            <span style={{ color: "var(--orange)" }}>cache-w:</span> {tokens.cache_creation_input_tokens.toLocaleString()}
          </span>
        </>
      )}
      {tokens.cache_read_input_tokens != null && tokens.cache_read_input_tokens > 0 && (
        <>
          <span style={{ opacity: 0.3 }}>|</span>
          <span title="Cache read input tokens">
            <span style={{ color: "var(--purple)" }}>cache-r:</span> {tokens.cache_read_input_tokens.toLocaleString()}
          </span>
        </>
      )}
    </span>
  );
}

function Card({ card, expanded, onToggle }: { card: CardData; expanded: boolean; onToggle: () => void }) {
  const defaultStyle = { border: "var(--accent)", icon: "👤", label: "User", headerBg: "rgba(88, 166, 255, 0.1)" };
  const style = cardStyles[card.type] || defaultStyle;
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
          flexWrap: "wrap",
        }}
      >
        <span>{style.icon}</span>
        <span>{style.label}</span>
        <Badge blockType={card.blockType} />
        {card.role && card.type !== "user" && card.type !== "assistant" && card.type !== "system" && (
          <span
            style={{
              fontSize: 10,
              color: "var(--text-muted)",
              fontWeight: 400,
              fontStyle: "italic",
            }}
          >
            ({card.role})
          </span>
        )}
        {card.toolName && (
          <span
            style={{
              color: "var(--purple)",
              fontFamily: "'SF Mono', 'Fira Code', monospace",
              fontSize: 12,
              fontWeight: 700,
              background: "rgba(188, 140, 255, 0.1)",
              padding: "1px 8px",
              borderRadius: 4,
            }}
          >
            {card.toolName}
          </span>
        )}
        {card.toolUseId && (
          <span
            style={{
              color: "var(--text-muted)",
              fontFamily: "'SF Mono', 'Fira Code', monospace",
              fontSize: 10,
              fontWeight: 400,
            }}
            title="Responds to tool_use with this ID"
          >
            id: {card.toolUseId.length > 20 ? card.toolUseId.slice(0, 20) + "..." : card.toolUseId}
          </span>
        )}
        {card.model && (
          <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>
            {card.model}
          </span>
        )}
        <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          {card.tokens && <TokenDisplay tokens={card.tokens} />}
          {card.timestamp && (
            <span style={{ color: "var(--text-muted)", fontWeight: 400, fontSize: 11 }}>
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
      {card.type === "image" ? (
        <div style={{ padding: "12px 14px", fontSize: 13 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 14px",
              background: "var(--bg-secondary)",
              borderRadius: 6,
              border: "1px solid var(--border)",
            }}
          >
            <span style={{ fontSize: 28, opacity: 0.6 }}>🖼️</span>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 2 }}>Image content</div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", display: "flex", gap: 10 }}>
                {card.imageInfo?.mediaType && <span>Type: {card.imageInfo.mediaType}</span>}
                {card.imageInfo?.width && card.imageInfo?.height && (
                  <span>Size: {card.imageInfo.width} x {card.imageInfo.height}</span>
                )}
                {card.imageInfo?.sourceType && <span>Source: {card.imageInfo.sourceType}</span>}
                {card.imageInfo?.dataLength && (
                  <span>Data: ~{Math.round(card.imageInfo.dataLength * 0.75 / 1024)} KB</span>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : card.type === "tool_use" ? (
        <div style={{ padding: "12px 14px", fontSize: 13 }}>
          <div
            style={{
              fontWeight: 600,
              fontSize: 14,
              color: "var(--purple)",
              marginBottom: 8,
              fontFamily: "'SF Mono', 'Fira Code', monospace",
            }}
          >
            {card.toolName}()
          </div>
          <div
            style={{
              background: "var(--bg-secondary)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "6px 12px",
                fontSize: 11,
                fontWeight: 600,
                color: "var(--text-muted)",
                borderBottom: "1px solid var(--border)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <span>Input</span>
              {shouldCollapse && !showFull && (
                <span
                  onClick={onToggle}
                  style={{ color: "var(--accent)", cursor: "pointer", fontWeight: 400, fontSize: 10 }}
                >
                  click expand to see full input
                </span>
              )}
            </div>
            <div
              style={{
                padding: "8px 12px",
                fontFamily: "'SF Mono', 'Fira Code', monospace",
                fontSize: 12,
                lineHeight: 1.5,
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
                maxHeight: showFull ? "none" : 120,
                overflow: "hidden",
                position: "relative",
                color: "var(--text-muted)",
              }}
            >
              {JSON.stringify(card.toolInput, null, 2)}
              {!showFull && (
                <div
                  style={{
                    position: "absolute",
                    bottom: 0,
                    left: 0,
                    right: 0,
                    height: 50,
                    background: "linear-gradient(transparent, var(--bg-secondary))",
                  }}
                />
              )}
            </div>
          </div>
        </div>
      ) : card.type === "tool_result" ? (
        <div style={{ padding: "12px 14px", fontSize: 13 }}>
          {card.toolUseId && (
            <div
              style={{
                fontSize: 11,
                color: "var(--text-muted)",
                marginBottom: 8,
                fontFamily: "'SF Mono', 'Fira Code', monospace",
              }}
            >
              Responding to tool_use_id: <span style={{ color: "var(--purple)" }}>{card.toolUseId}</span>
            </div>
          )}
          <div
            style={{
              background: "var(--bg-secondary)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              padding: "8px 12px",
              fontFamily: "'SF Mono', 'Fira Code', monospace",
              fontSize: 12,
              lineHeight: 1.5,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              maxHeight: showFull ? "none" : 150,
              overflow: "hidden",
              position: "relative",
              color: "var(--text-muted)",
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
                  background: "linear-gradient(transparent, var(--bg-secondary))",
                }}
              />
            )}
          </div>
        </div>
      ) : (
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
      )}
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
