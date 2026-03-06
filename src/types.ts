export interface LogEntry {
  _session_id: string | null;
  type: string;
  id?: string;
  request_id?: string;
  timestamp: string;
  method?: string;
  url?: string;
  status_code?: number;
  headers: Record<string, string>;
  body: unknown;
}

export interface Message {
  role: "user" | "assistant" | "system";
  content: string | ContentBlock[];
}

export interface ContentBlock {
  type: "text" | "tool_use" | "tool_result" | "thinking" | "image";
  text?: string;
  thinking?: string;
  name?: string;
  id?: string;
  tool_use_id?: string;
  input?: unknown;
  content?: string | ContentBlock[];
  source?: {
    type?: string;
    media_type?: string;
    data?: string;
    url?: string;
    width?: number;
    height?: number;
  };
}
