import type { LocalByokConfig, ResearchThread } from "@/types/research";

const BYOK_STORAGE_KEY = "prob_byok_config";
const THREADS_STORAGE_KEY = "prob_research_threads";

export const DEFAULT_BYOK_CONFIG: LocalByokConfig = {
  llmProvider: "openai",
  llmApiKey: "",
  llmModel: "",
  customBaseUrl: "",
  tavilyApiKey: "",
};

export function loadByokConfig(): LocalByokConfig {
  if (typeof window === "undefined") return DEFAULT_BYOK_CONFIG;
  try {
    const raw = window.localStorage.getItem(BYOK_STORAGE_KEY);
    if (!raw) return DEFAULT_BYOK_CONFIG;
    const parsed = JSON.parse(raw) as Partial<LocalByokConfig>;
    return {
      llmProvider: parsed.llmProvider || "openai",
      llmApiKey: parsed.llmApiKey || "",
      llmModel: parsed.llmModel || "",
      customBaseUrl: parsed.customBaseUrl || "",
      tavilyApiKey: parsed.tavilyApiKey || "",
    };
  } catch {
    return DEFAULT_BYOK_CONFIG;
  }
}

export function saveByokConfig(cfg: LocalByokConfig): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(cfg));
}

export function loadThreads(): ResearchThread[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(THREADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveThreads(threads: ResearchThread[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(THREADS_STORAGE_KEY, JSON.stringify(threads));
}

export function maskKey(key: string): string {
  const clean = key.trim();
  if (!clean) return "";
  if (clean.length <= 8) return `••••${clean.slice(-2)}`;
  const prefix = clean.slice(0, 3).includes("-") ? clean.slice(0, 3) : "";
  return `${prefix}••••${clean.slice(-4)}`;
}
