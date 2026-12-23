export type LLMProvider = "openai" | "gemini" | "anthropic" | "custom";

export interface LocalByokConfig {
  llmProvider: LLMProvider;
  llmApiKey: string;
  llmModel: string;
  customBaseUrl: string;
  tavilyApiKey: string;
}

export interface QuotaStatus {
  free_limit: number;
  used: number;
  remaining: number;
  limit_reached: boolean;
  has_server_tavily_key: boolean;
  using_personal_tavily_key: boolean;
  requires_user_tavily_key: boolean;
}

export interface SessionResponse {
  quota: QuotaStatus;
}

export interface SearchSource {
  title: string;
  url: string;
  snippet: string;
}

export type StageName = "search" | "reader" | "writer" | "critic";
export type StageState = "idle" | "running" | "completed" | "error";

export interface PipelineStages {
  search: StageState;
  reader: StageState;
  writer: StageState;
  critic: StageState;
}

export interface ResearchResult {
  topic: string;
  query: string;
  sources: SearchSource[];
  scraped_url: string;
  scraped_title: string;
  reader_notes: string;
  report: string;
  feedback: string;
  score: number | null;
  model: string;
}

export interface ResearchTurn {
  id: string;
  topic: string;
  result: ResearchResult;
  createdAt: string;
}

export interface ResearchThread {
  id: string;
  title: string;
  turns: ResearchTurn[];
  updatedAt: string;
}
