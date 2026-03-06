import { useState } from "react";
import type { Message, ContentBlock } from "./types.ts";

function RenderContentBlock({ block }: { block: ContentBlock }) {
  const [showThinking, setShowThinking] = useState(false);

  if (block.type === "text") {
    return <div className="content-block">{block.text}</div>;
  }

  if (block.type === "thinking") {
    return (
      <div className="content-block">
        <span className="thinking-toggle" onClick={() => setShowThinking(!showThinking)}>
          {showThinking ? "▼ Thinking" : "▶ Thinking (click to expand)"}
        </span>
        {showThinking && (
          <div className="thinking-block">{block.thinking}</div>
        )}
      </div>
    );
  }

  if (block.type === "tool_use") {
    return (
      <div className="content-block tool-use">
        <div className="tool-name">Tool: {block.name}</div>
        <div className="tool-input">
          {JSON.stringify(block.input, null, 2)}
        </div>
      </div>
    );
  }

  if (block.type === "tool_result") {
    const content = typeof block.content === "string"
      ? block.content
      : JSON.stringify(block.content, null, 2);
    return (
      <div className="content-block tool-use">
        <div className="tool-name">Tool Result</div>
        <div className="tool-input">{content}</div>
      </div>
    );
  }

  // Fallback
  return (
    <div className="content-block">
      <div className="json-view" style={{ fontSize: 12 }}>
        {JSON.stringify(block, null, 2)}
      </div>
    </div>
  );
}

function RenderContent({ content }: { content: string | ContentBlock[] }) {
  if (typeof content === "string") {
    return <div>{content}</div>;
  }

  if (Array.isArray(content)) {
    return (
      <>
        {content.map((block, i) => (
          <RenderContentBlock key={i} block={block} />
        ))}
      </>
    );
  }

  return <div>{JSON.stringify(content, null, 2)}</div>;
}

interface ConversationViewProps {
  messages: Message[];
}

export function ConversationView({ messages }: ConversationViewProps) {
  return (
    <div className="conversation">
      {messages.map((msg, i) => (
        <div key={i} className="conversation-message">
          <div className={`conversation-message-header role-${msg.role}`}>
            {msg.role}
            {typeof msg.content === "string" && (
              <span style={{ color: "var(--text-muted)", fontWeight: 400, fontSize: 11 }}>
                {msg.content.length} chars
              </span>
            )}
            {Array.isArray(msg.content) && (
              <span style={{ color: "var(--text-muted)", fontWeight: 400, fontSize: 11 }}>
                {msg.content.length} blocks
              </span>
            )}
          </div>
          <div className="conversation-message-body">
            <RenderContent content={msg.content} />
          </div>
        </div>
      ))}
    </div>
  );
}
