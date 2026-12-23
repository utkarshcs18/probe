"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Atom,
  Clock,
  Home,
  Leaf,
  Loader2,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  AlertTriangle,
  X,
} from "lucide-react";
import BrandLogo from "@/components/BrandLogo";
import PipelineProgress from "@/components/PipelineProgress";
import ReportWorkspace from "@/components/ReportWorkspace";
import SettingsPanel from "@/components/SettingsPanel";
import {
  DEFAULT_BYOK_CONFIG,
  loadByokConfig,
  loadThreads,
  saveByokConfig,
  saveThreads,
} from "@/lib/storage";
import type {
  LocalByokConfig,
  PipelineStages,
  QuotaStatus,
  ResearchResult,
  ResearchThread,
  SearchSource,
  SessionResponse,
  StageName,
} from "@/types/research";

type NavTab = "new" | "history" | "settings";

const SUGGESTIONS = [
  { label: "AI agents & MCP adoption in 2026", icon: "trend" },
  { label: "Solid-state battery breakthroughs", icon: "atom" },
  { label: "Nuclear power for AI data centers", icon: "leaf" },
] as const;

const INITIAL_STAGES: PipelineStages = {
  search: "idle",
  reader: "idle",
  writer: "idle",
  critic: "idle",
};

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<NavTab>("new");
  const [settingsSection, setSettingsSection] = useState<"llm" | "tavily">("llm");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mounted, setMounted] = useState(false);

  const [byok, setByok] = useState<LocalByokConfig>(DEFAULT_BYOK_CONFIG);
  const [quota, setQuota] = useState<QuotaStatus | null>(null);
  const [threads, setThreads] = useState<ResearchThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);

  const [topic, setTopic] = useState("");
  const [pendingTopic, setPendingTopic] = useState("");
  const [highlightTavily, setHighlightTavily] = useState(false);

  const [isRunning, setIsRunning] = useState(false);
  const [stages, setStages] = useState<PipelineStages>(INITIAL_STAGES);
  const [statusMessage, setStatusMessage] = useState("");
  const [liveQuery, setLiveQuery] = useState<string | undefined>();
  const [liveScrapedUrl, setLiveScrapedUrl] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const activeThread = threads.find((t) => t.id === activeThreadId) || null;

  useEffect(() => {
    if (chatScrollRef.current && (isRunning || activeThread?.turns.length)) {
      chatScrollRef.current.scrollTo({
        top: chatScrollRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [isRunning, activeThread?.turns.length]);

  const refreshQuota = useCallback(async (cfg: LocalByokConfig) => {
    try {
      const res = await fetch("/api/session", {
        credentials: "include",
        headers: {
          "X-LLM-Provider": cfg.llmProvider,
          ...(cfg.tavilyApiKey ? { "X-Tavily-Key": cfg.tavilyApiKey } : {}),
        },
      });
      if (res.ok) {
        const data: SessionResponse = await res.json();
        setQuota(data.quota);
        if (data.quota.limit_reached && !cfg.tavilyApiKey) {
          setHighlightTavily(true);
        }
      }
    } catch {
      // Backend might still be starting
    }
  }, []);

  useEffect(() => {
    setMounted(true);
    if (window.innerWidth < 768) {
      setSidebarOpen(false);
    }
    const storedCfg = loadByokConfig();
    const storedThreads = loadThreads();
    setByok(storedCfg);
    setThreads(storedThreads);
    refreshQuota(storedCfg);
  }, [refreshQuota]);

  if (!mounted) {
    return <div className="h-screen bg-[#FAF9FC]" />;
  }

  function handleSaveConfig(next: LocalByokConfig) {
    setByok(next);
    saveByokConfig(next);
    setError(null);
    if (next.tavilyApiKey) {
      setHighlightTavily(false);
    }
    refreshQuota(next);
    if (next.llmApiKey && topic.trim()) {
      setActiveTab("new");
    }
  }

  function handleNewResearch() {
    if (isRunning) return;
    setActiveTab("new");
    setActiveThreadId(null);
    setTopic("");
    setPendingTopic("");
    setStages(INITIAL_STAGES);
    setStatusMessage("");
    setLiveQuery(undefined);
    setLiveScrapedUrl(undefined);
    setError(null);
  }

  function handleDeleteThread(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    const next = threads.filter((t) => t.id !== id);
    setThreads(next);
    saveThreads(next);
    if (activeThreadId === id) {
      setActiveThreadId(null);
    }
  }

  async function handleRunResearch(e: React.FormEvent) {
    e.preventDefault();
    const cleanTopic = topic.trim();
    if (!cleanTopic || isRunning) return;

    if (!byok.llmApiKey) {
      setHighlightTavily(false);
      setActiveTab("settings");
      setError("Add your LLM API key in Settings to start researching.");
      return;
    }

    if (quota?.limit_reached && !byok.tavilyApiKey) {
      setHighlightTavily(true);
      setActiveTab("settings");
      setError(
        `Tavily limit (${quota.free_limit} searches) is over. Please add your own Tavily API key.`
      );
      return;
    }

    setActiveTab("new");
    setError(null);
    setPendingTopic(cleanTopic);
    setTopic("");
    setLiveQuery(undefined);
    setLiveScrapedUrl(undefined);
    setIsRunning(true);
    setStages({ search: "running", reader: "idle", writer: "idle", critic: "idle" });
    setStatusMessage("Starting research pipeline...");

    const historyPayload = (activeThread?.turns || []).slice(-3).map((turn) => ({
      topic: turn.topic,
      report: turn.result.report.slice(0, 6000),
    }));

    try {
      const res = await fetch("/api/research/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-LLM-Provider": byok.llmProvider,
          "X-LLM-Key": byok.llmApiKey,
          ...(byok.llmModel ? { "X-LLM-Model": byok.llmModel } : {}),
          ...(byok.customBaseUrl ? { "X-Custom-Base-Url": byok.customBaseUrl } : {}),
          ...(byok.tavilyApiKey ? { "X-Tavily-Key": byok.tavilyApiKey } : {}),
        },
        credentials: "include",
        body: JSON.stringify({ topic: cleanTopic, history: historyPayload }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        if (errData.code === "TAVILY_LIMIT_REACHED") {
          setHighlightTavily(true);
          setActiveTab("settings");
          await refreshQuota(byok);
        } else if (errData.code === "LLM_KEY_REQUIRED") {
          setHighlightTavily(false);
          setActiveTab("settings");
        }
        throw new Error(errData.detail || `Request failed (${res.status})`);
      }

      if (!res.body) {
        throw new Error("Streaming response body was empty.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() || "";

        for (const chunk of chunks) {
          const line = chunk.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;

          const event = JSON.parse(line.slice(6));

          if (event.type === "stage") {
            const stageName = event.stage as StageName;
            setStages((prev) => ({ ...prev, [stageName]: event.status }));
            if (event.message) setStatusMessage(event.message);
            if (stageName === "search" && event.status === "completed" && event.data?.query) {
              setLiveQuery(event.data.query);
            }
            if (stageName === "reader" && event.status === "completed" && event.data?.url) {
              setLiveScrapedUrl(event.data.url);
            }
          } else if (event.type === "done") {
            const doneData = event.data as ResearchResult & { sources: SearchSource[] };
            const newTurn = {
              id: crypto.randomUUID(),
              topic: cleanTopic,
              result: doneData,
              createdAt: new Date().toISOString(),
            };

            setThreads((prev) => {
              let updated: ResearchThread[];
              if (activeThreadId && prev.some((t) => t.id === activeThreadId)) {
                updated = prev.map((t) =>
                  t.id === activeThreadId
                    ? {
                        ...t,
                        turns: [...t.turns, newTurn],
                        updatedAt: new Date().toISOString(),
                      }
                    : t
                );
              } else {
                const newThread: ResearchThread = {
                  id: crypto.randomUUID(),
                  title: cleanTopic.slice(0, 60),
                  turns: [newTurn],
                  updatedAt: new Date().toISOString(),
                };
                setActiveThreadId(newThread.id);
                updated = [newThread, ...prev];
              }
              saveThreads(updated);
              return updated;
            });

            setPendingTopic("");
            setStatusMessage("Complete");
            if (event.session?.quota) {
              setQuota(event.session.quota);
              if (event.session.quota.limit_reached && !byok.tavilyApiKey) {
                setHighlightTavily(true);
              }
            } else {
              await refreshQuota(byok);
            }
          } else if (event.type === "error") {
            throw new Error(event.detail || "Pipeline error occurred.");
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run research.");
      setStages((prev) => {
        const updated = { ...prev };
        (Object.keys(updated) as StageName[]).forEach((k) => {
          if (updated[k] === "running") updated[k] = "error";
        });
        return updated;
      });
    } finally {
      setIsRunning(false);
    }
  }

  const hasLlmKey = Boolean(byok.llmApiKey);
  const usingPersonalTavily = Boolean(byok.tavilyApiKey);
  const requiresTavily = Boolean(quota?.limit_reached && !usingPersonalTavily);
  const hasThread = Boolean(activeThread || isRunning || pendingTopic);

  return (
    <div className="h-[100dvh] flex bg-[#FFFBFD] text-[#1F1720] overflow-hidden">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/25 backdrop-blur-[1px] md:hidden"
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar (Drawer on mobile, collapsible rail on desktop) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 md:static flex flex-col justify-between border-r border-[#ECEAF4] bg-white transition-all duration-200 shrink-0 ${
          sidebarOpen
            ? "w-64 md:w-60 translate-x-0"
            : "-translate-x-full md:translate-x-0 md:w-16"
        }`}
      >
        <div>
          {/* Brand Top-Left */}
          <div
            className={`flex items-center gap-2.5 h-16 px-4 ${
              sidebarOpen ? "justify-between md:justify-start" : "justify-center"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <BrandLogo className="h-7 w-7 shrink-0" />
              {sidebarOpen && (
                <span className="text-lg font-semibold tracking-tight text-[#1E1B2E]">Probe</span>
              )}
            </div>
            {sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="rounded-lg p-1.5 text-[#5E5A72] hover:bg-[#FDF2F8] md:hidden"
                aria-label="Close menu"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Navigation: New Research, History, Settings */}
          <nav className="px-3 pt-2 space-y-1.5">
            <button
              type="button"
              onClick={() => {
                handleNewResearch();
                if (window.innerWidth < 768) setSidebarOpen(false);
              }}
              title="New Research"
              className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                activeTab === "new"
                  ? "bg-[#FCE7F3] text-[#DB2777]"
                  : "text-[#4B475C] hover:bg-[#FDF2F8] hover:text-[#1F1720]"
              } ${!sidebarOpen ? "md:justify-center md:px-0" : ""}`}
            >
              <Home className="h-4 w-4 shrink-0" />
              {sidebarOpen && <span>New Research</span>}
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("history");
                if (window.innerWidth < 768) setSidebarOpen(false);
              }}
              title="History"
              className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                activeTab === "history"
                  ? "bg-[#FCE7F3] text-[#DB2777]"
                  : "text-[#4B475C] hover:bg-[#FDF2F8] hover:text-[#1F1720]"
              } ${!sidebarOpen ? "md:justify-center md:px-0" : ""}`}
            >
              <Clock className="h-4 w-4 shrink-0" />
              {sidebarOpen && <span>History</span>}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("settings")}
              title="Settings"
              className={`relative w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                activeTab === "settings"
                  ? "bg-[#FCE7F3] text-[#DB2777]"
                  : "text-[#4B475C] hover:bg-[#FDF2F8] hover:text-[#1F1720]"
              } ${!sidebarOpen ? "md:justify-center md:px-0" : ""}`}
            >
              <Settings className="h-4 w-4 shrink-0" />
              {sidebarOpen && <span>Settings</span>}
              {(!hasLlmKey || requiresTavily) && (
                <span className="ml-auto h-2 w-2 rounded-full bg-[#D97706]" />
              )}
            </button>

            {sidebarOpen && activeTab === "settings" && (
              <div className="pl-7 pr-1 pt-0.5 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setSettingsSection("llm");
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  className={`w-full text-left rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    settingsSection === "llm"
                      ? "bg-[#FDF2F8] text-[#DB2777]"
                      : "text-[#5E5A72] hover:bg-[#FDF2F8] hover:text-[#1F1720]"
                  }`}
                >
                  LLM Setting
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsSection("tavily");
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  className={`w-full text-left rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    settingsSection === "tavily"
                      ? "bg-[#FDF2F8] text-[#DB2777]"
                      : "text-[#5E5A72] hover:bg-[#FDF2F8] hover:text-[#1F1720]"
                  }`}
                >
                  Tavily Setting
                </button>
              </div>
            )}
          </nav>
        </div>

        {/* Bottom Sidebar On/Off Toggle (Desktop) */}
        <div className="hidden md:block p-3 border-t border-[#F1EFF8]">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium text-[#5E5A72] hover:bg-[#F6F5FA] hover:text-[#1E1B2E] transition ${
              !sidebarOpen ? "justify-center px-0" : ""
            }`}
          >
            {sidebarOpen ? (
              <>
                <PanelLeftClose className="h-4 w-4 shrink-0 text-[#DB2777]" />
                <span>Hide Sidebar</span>
              </>
            ) : (
              <PanelLeftOpen className="h-4 w-4 shrink-0 text-[#DB2777]" />
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area with Subtle Pink Corner Glows */}
      <div className="relative flex-1 flex flex-col min-w-0 overflow-hidden bg-[#FFFBFD]">
        {/* Decorative background glows */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/4 h-80 w-80 rounded-full bg-[#FCE7F3]/70 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-16 h-96 w-96 rounded-full bg-[#FBCFE8]/60 blur-3xl"
        />

        {/* Top Bar: Mobile Menu + Brand on mobile, Tavily Leftovers on right */}
        <header className="relative z-10 flex items-center justify-between md:justify-end px-4 sm:px-6 h-14 sm:h-16 shrink-0">
          <div className="flex items-center gap-2.5 md:hidden">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-[#4B475C] hover:bg-[#FDF2F8]"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <BrandLogo className="h-6 w-6" />
            <span className="text-base font-semibold text-[#1E1B2E]">Probe</span>
          </div>
          {quota && (
            <button
              type="button"
              onClick={() => {
                setSettingsSection("tavily");
                setActiveTab("settings");
              }}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-medium shadow-2xs transition ${
                usingPersonalTavily
                  ? "border-[#10A37F]/30 bg-white text-[#0D8A6B] hover:bg-[#FDF2F8]"
                  : requiresTavily
                  ? "border-[#D97706]/40 bg-[#FEF3C7] text-[#92400E]"
                  : "border-[#F3E2EC] bg-white text-[#3F3B52] hover:bg-[#FDF2F8]"
              }`}
            >
              {usingPersonalTavily ? (
                <>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Personal Tavily Active
                </>
              ) : requiresTavily ? (
                <>
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Tavily Limit Over (0/{quota.free_limit})
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5 text-[#DB2777]" />
                  {quota.remaining}/{quota.free_limit} Tavily Left
                </>
              )}
            </button>
          )}
        </header>

        {/* View Switching */}
        {activeTab === "settings" ? (
          <main className="relative z-10 flex-1 overflow-y-auto">
            <SettingsPanel
              config={byok}
              onSaveConfig={handleSaveConfig}
              quota={quota}
              highlightTavily={highlightTavily}
              section={settingsSection}
            />
          </main>
        ) : activeTab === "history" ? (
          <main className="relative z-10 flex-1 overflow-y-auto px-6 py-6">
            <div className="mx-auto max-w-3xl space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-semibold text-[#1E1B2E]">Research History</h2>
                  <p className="text-sm text-[#6B677E] mt-0.5">
                    Saved locally in your browser&apos;s localStorage.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleNewResearch}
                  className="rounded-full bg-[#DB2777] px-4 py-2 text-xs font-medium text-white hover:bg-[#BE185D] transition"
                >
                  + New Research
                </button>
              </div>

              {threads.length === 0 ? (
                <div className="rounded-2xl border border-[#ECEAF4] bg-white p-12 text-center space-y-3">
                  <Clock className="h-8 w-8 text-[#A49FC0] mx-auto" />
                  <p className="text-sm text-[#6B677E]">No research history yet.</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {threads.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => {
                        setActiveThreadId(t.id);
                        setActiveTab("new");
                        setError(null);
                      }}
                      className="group flex items-center justify-between gap-4 rounded-2xl border border-[#ECEAF4] bg-white px-5 py-4 cursor-pointer hover:border-[#C8C2EC] hover:shadow-xs transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <MessageSquare className="h-4 w-4 shrink-0 text-[#5B4CE6]" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#1E1B2E] truncate">
                            {t.title}
                          </div>
                          <div className="text-xs text-[#858099] mt-0.5">
                            {t.turns.length} {t.turns.length === 1 ? "report" : "reports"} •{" "}
                            {new Date(t.updatedAt).toLocaleDateString()}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteThread(t.id, e)}
                        className="rounded-lg p-1.5 text-[#9B96B0] hover:bg-red-50 hover:text-red-600 transition"
                        aria-label="Delete thread"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </main>
        ) : !hasThread ? (
          /* Welcome Screen */
          <main className="relative z-10 flex-1 overflow-y-auto px-5 sm:px-8">
            <div className="min-h-full flex flex-col items-center max-w-3xl mx-auto py-8">
              <div className="flex-1 flex flex-col items-center justify-center w-full space-y-7">
                {/* Centered Sparkle + Hello! */}
                <div className="text-center space-y-3">
                  <BrandLogo className="h-11 w-11 mx-auto" />
                  <h1 className="text-4xl sm:text-[42px] font-bold tracking-tight text-[#1E1B2E]">
                    Hello!
                  </h1>
                  <p className="text-2xl sm:text-[28px] text-[#353245] font-normal">
                    What would you like to{" "}
                    <span className="font-serif-editorial italic text-[#DB2777]">research</span>{" "}
                    today?
                  </p>
                </div>

                {/* Pill Search Bar */}
                <form onSubmit={handleRunResearch} className="w-full max-w-2xl">
                  <div className="flex items-center gap-3 rounded-full border border-[#F3E2EC] bg-white px-4 py-2 shadow-[0_6px_28px_rgba(219,39,119,0.08)] focus-within:border-[#F472B6] transition">
                    <BrandLogo className="h-5 w-5 shrink-0" />
                    <input
                      type="text"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="Ask anything..."
                      disabled={isRunning}
                      className="flex-1 bg-transparent py-2 text-[15px] text-[#1F1720] placeholder:text-[#9893AD] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isRunning || !topic.trim()}
                      aria-label="Run research"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DB2777] text-white hover:bg-[#BE185D] disabled:bg-[#F3E2EC] disabled:text-[#9893AD] transition"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                </form>

                {error && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-[#D97706]/30 bg-[#FEF3C7]/70 px-4 py-2.5 text-sm text-[#92400E]">
                    <span>{error}</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("settings")}
                      className="underline font-medium"
                    >
                      Open Settings
                    </button>
                  </div>
                )}

                {/* 3 Trending Suggestion Chips */}
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {SUGGESTIONS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => setTopic(item.label)}
                      className="inline-flex items-center gap-2 rounded-full border border-[#E6E4F0] bg-white px-4 py-2 text-xs sm:text-[13px] font-medium text-[#3F3B52] hover:border-[#C8C2EC] hover:bg-[#F7F5FD] transition shadow-2xs"
                    >
                      {item.icon === "trend" && (
                        <TrendingUp className="h-3.5 w-3.5 text-[#DB2777]" />
                      )}
                      {item.icon === "atom" && (
                        <Atom className="h-3.5 w-3.5 text-[#DB2777]" />
                      )}
                      {item.icon === "leaf" && (
                        <Leaf className="h-3.5 w-3.5 text-[#10A37F]" />
                      )}
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bottom Divider pushed to bottom */}
              <div className="flex items-center gap-4 text-xs text-[#8E89A3] pt-6 pb-2 w-full max-w-md mt-auto">
                <div className="h-px flex-1 bg-[#E6E4F0]" />
                <span>Explore &nbsp;•&nbsp; Learn &nbsp;•&nbsp; Discover</span>
                <div className="h-px flex-1 bg-[#E6E4F0]" />
              </div>
            </div>
          </main>
        ) : (
          /* Active Research Thread with Bottom-Pinned Follow-Up Composer */
          <div className="relative z-10 flex-1 flex flex-col min-h-0">
            <main ref={chatScrollRef} className="flex-1 overflow-y-auto px-5 sm:px-8">
              <div className="mx-auto max-w-5xl py-6 space-y-8">
                {activeThread?.turns.map((turn) => (
                  <div key={turn.id} className="space-y-5">
                    <div className="flex justify-end">
                      <div className="max-w-2xl rounded-2xl bg-[#FCE7F3] px-4 py-3 text-[15px] font-medium text-[#1F1720]">
                        {turn.topic}
                      </div>
                    </div>
                    <ReportWorkspace result={turn.result} />
                  </div>
                ))}

                {isRunning && pendingTopic && (
                  <div className="space-y-4">
                    <div className="flex justify-end">
                      <div className="max-w-2xl rounded-2xl bg-[#FCE7F3] px-4 py-3 text-[15px] font-medium text-[#1F1720]">
                        {pendingTopic}
                      </div>
                    </div>
                    <PipelineProgress
                      stages={stages}
                      statusMessage={statusMessage}
                      searchQuery={liveQuery}
                      scrapedUrl={liveScrapedUrl}
                    />
                  </div>
                )}

                {error && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D97706]/30 bg-[#FEF3C7]/70 px-4 py-3 text-sm text-[#92400E]">
                    <span>{error}</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("settings")}
                      className="shrink-0 rounded-lg bg-white border border-[#E6E4F0] px-3 py-1.5 text-xs font-medium text-[#1E1B2E] hover:bg-[#F6F5FA]"
                    >
                      Open Settings
                    </button>
                  </div>
                )}
              </div>
            </main>

            {/* Bottom-Pinned Follow-Up Bar */}
            <div className="px-5 sm:px-8 pb-5 pt-2 bg-[#FFFBFD]/90 backdrop-blur-sm">
              <form onSubmit={handleRunResearch} className="mx-auto max-w-2xl">
                <div className="flex items-center gap-3 rounded-full border border-[#F3E2EC] bg-white px-4 py-2 shadow-[0_6px_28px_rgba(219,39,119,0.09)] focus-within:border-[#F472B6] transition">
                  <BrandLogo className="h-5 w-5 shrink-0" />
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Ask a follow-up based on previous research..."
                    disabled={isRunning}
                    className="flex-1 bg-transparent py-1.5 text-[15px] text-[#1F1720] placeholder:text-[#9893AD] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={isRunning || !topic.trim()}
                    aria-label="Run research"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#DB2777] text-white hover:bg-[#BE185D] disabled:bg-[#F3E2EC] disabled:text-[#9893AD] transition"
                  >
                    {isRunning ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
