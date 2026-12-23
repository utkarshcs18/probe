"use client";

import React, { useEffect, useState } from "react";
import {
  KeyRound,
  Lock,
  ShieldCheck,
  Trash2,
  X,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { maskKey } from "@/lib/storage";
import type { LLMProvider, LocalByokConfig, QuotaStatus } from "@/types/research";

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: LocalByokConfig;
  onSaveConfig: (next: LocalByokConfig) => void;
  quota: QuotaStatus | null;
  highlightTavily?: boolean;
}

const PROVIDER_META: Record<
  LLMProvider,
  {
    label: string;
    short: string;
    defaultModel: string;
    defaultBaseUrl: string;
    placeholderKey: string;
  }
> = {
  openai: {
    label: "OpenAI",
    short: "GPT-4o / o-series",
    defaultModel: "gpt-4o-mini",
    defaultBaseUrl: "https://api.openai.com/v1",
    placeholderKey: "sk-proj-...",
  },
  gemini: {
    label: "Gemini",
    short: "Google AI",
    defaultModel: "gemini-2.5-flash",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    placeholderKey: "AIzaSy...",
  },
  anthropic: {
    label: "Anthropic",
    short: "Claude",
    defaultModel: "claude-3-5-sonnet-latest",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    placeholderKey: "sk-ant-...",
  },
  custom: {
    label: "Custom",
    short: "OpenAI-compatible",
    defaultModel: "gpt-4o-mini",
    defaultBaseUrl: "https://api.together.xyz/v1",
    placeholderKey: "sk-...",
  },
};

export default function ApiKeyModal({
  isOpen,
  onClose,
  config,
  onSaveConfig,
  quota,
  highlightTavily = false,
}: ApiKeyModalProps) {
  const [provider, setProvider] = useState<LLMProvider>("openai");
  const [llmModel, setLlmModel] = useState("");
  const [customBaseUrl, setCustomBaseUrl] = useState("");
  const [llmApiKey, setLlmApiKey] = useState("");
  const [tavilyApiKey, setTavilyApiKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setProvider(config.llmProvider || "openai");
      setLlmModel(config.llmModel || "");
      setCustomBaseUrl(config.customBaseUrl || "");
      setLlmApiKey("");
      setTavilyApiKey("");
      setError(null);
    }
  }, [config, isOpen]);

  if (!isOpen) return null;

  const hasLlmKey = Boolean(config.llmApiKey);
  const hasTavilyKey = Boolean(config.tavilyApiKey);
  const requiresTavily = Boolean(quota?.limit_reached && !hasTavilyKey);
  const usedPct =
    quota && quota.free_limit > 0
      ? Math.min(100, Math.round((quota.used / quota.free_limit) * 100))
      : 100;

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (provider === "custom" && !customBaseUrl.trim()) {
      setError("Custom provider Base URL (https://...) is required.");
      return;
    }

    const next: LocalByokConfig = {
      llmProvider: provider,
      llmModel: llmModel.trim(),
      customBaseUrl: provider === "custom" ? customBaseUrl.trim() : "",
      llmApiKey: llmApiKey.trim() || config.llmApiKey,
      tavilyApiKey: tavilyApiKey.trim() || config.tavilyApiKey,
    };

    onSaveConfig(next);
    setLlmApiKey("");
    setTavilyApiKey("");
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  }

  function handleClearSingle(target: "llm" | "tavily") {
    const next: LocalByokConfig = {
      ...config,
      ...(target === "llm" ? { llmApiKey: "" } : { tavilyApiKey: "" }),
    };
    onSaveConfig(next);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[2px] p-4">
      <div className="relative w-full max-w-xl rounded-2xl border border-[#E5E5E5] bg-[#FAF9F6] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E5E5E5] bg-white px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#10A37F]/10 text-[#10A37F]">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#1C1917]">
                Probe API Configuration
              </h2>
              <p className="text-xs text-[#6B6B6B]">
                Saved strictly in your browser&apos;s localStorage — never stored on server
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#6B6B6B] hover:bg-[#F3F3F2] hover:text-[#1C1917] transition"
            aria-label="Close settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="max-h-[82vh] overflow-y-auto p-5 space-y-4">
          {(highlightTavily || requiresTavily) && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#D97706]/40 bg-[#FEF3C7]/70 px-4 py-3 text-xs text-[#92400E]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#D97706] mt-0.5" />
              <div>
                <p className="font-semibold">Tavily limit is over</p>
                <p className="mt-0.5 leading-relaxed">
                  You have reached the {quota?.free_limit ?? 10}-search starter limit. Please enter
                  your own Tavily API key below to continue.
                </p>
              </div>
            </div>
          )}

          {/* LLM Provider Tabs + Inputs */}
          <div className="rounded-xl border border-[#E5E5E5] bg-white p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#6B6B6B]">
                1. Choose LLM Provider
              </span>
              {hasLlmKey && (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#10A37F]/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#0D8A6B]">
                    <Lock className="h-3 w-3" />
                    {maskKey(config.llmApiKey)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleClearSingle("llm")}
                    className="text-xs text-[#8A847C] hover:text-red-600 transition inline-flex items-center gap-1"
                    title="Remove saved LLM key"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                Object.entries(PROVIDER_META) as [
                  LLMProvider,
                  (typeof PROVIDER_META)[LLMProvider]
                ][]
              ).map(([key, meta]) => {
                const active = provider === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setProvider(key)}
                    className={`rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                      active
                        ? "border-[#1C1917] bg-[#1C1917] text-white shadow-sm"
                        : "border-[#E5E5E5] bg-[#FAF9F6] text-[#1C1917] hover:border-[#BDBDBD] hover:bg-[#F3F3F2]"
                    }`}
                  >
                    <div className="text-xs font-semibold">{meta.label}</div>
                    <div
                      className={`text-[10px] mt-0.5 truncate ${
                        active ? "text-white/75" : "text-[#6B6B6B]"
                      }`}
                    >
                      {meta.short}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">Model</label>
                <input
                  type="text"
                  value={llmModel}
                  onChange={(e) => setLlmModel(e.target.value)}
                  placeholder={PROVIDER_META[provider].defaultModel}
                  className="w-full rounded-lg border border-[#E5E5E5] bg-[#FAF9F6] px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#9CA3AF] focus:border-[#1C1917] focus:bg-white focus:outline-none transition"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">
                  Base URL {provider === "custom" ? "(Required)" : "(Default)"}
                </label>
                <input
                  type="url"
                  value={
                    provider === "custom"
                      ? customBaseUrl
                      : PROVIDER_META[provider].defaultBaseUrl
                  }
                  readOnly={provider !== "custom"}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                  placeholder={PROVIDER_META[provider].defaultBaseUrl}
                  className={`w-full rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm focus:outline-none transition ${
                    provider === "custom"
                      ? "bg-[#FAF9F6] text-[#1C1917] focus:border-[#1C1917] focus:bg-white"
                      : "bg-[#F3F3F2] text-[#6B6B6B] cursor-default"
                  }`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1">
                {hasLlmKey
                  ? `Replace ${PROVIDER_META[provider].label} API Key`
                  : `${PROVIDER_META[provider].label} API Key`}
              </label>
              <input
                type="password"
                autoComplete="off"
                value={llmApiKey}
                onChange={(e) => setLlmApiKey(e.target.value)}
                placeholder={
                  hasLlmKey
                    ? "Leave blank to keep existing key"
                    : PROVIDER_META[provider].placeholderKey
                }
                className="w-full rounded-lg border border-[#E5E5E5] bg-[#FAF9F6] px-3 py-2 font-mono text-sm text-[#1C1917] placeholder:text-[#9CA3AF] focus:border-[#1C1917] focus:bg-white focus:outline-none transition"
              />
            </div>
          </div>

          {/* Tavily Section */}
          <div
            className={`rounded-xl border bg-white p-4 space-y-3 transition ${
              highlightTavily || requiresTavily
                ? "border-[#D97706] ring-2 ring-[#D97706]/15"
                : "border-[#E5E5E5]"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#6B6B6B]">
                2. Tavily Web Search Key
              </span>
              {hasTavilyKey && (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#10A37F]/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#0D8A6B]">
                    <Lock className="h-3 w-3" />
                    {maskKey(config.tavilyApiKey)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleClearSingle("tavily")}
                    className="text-xs text-[#8A847C] hover:text-red-600 transition inline-flex items-center gap-1"
                    title="Remove saved Tavily key"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {quota && (
              <div className="rounded-lg bg-[#F5F5F4] p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#1C1917]">
                    Starter Tavily Search Quota
                  </span>
                  <span className="font-mono text-[#57534E]">
                    {quota.used} / {quota.free_limit} used
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5E5E5]">
                  <div
                    className={`h-full transition-all ${
                      quota.limit_reached ? "bg-[#D97706]" : "bg-[#10A37F]"
                    }`}
                    style={{ width: `${usedPct}%` }}
                  />
                </div>
                <p className="text-[11px] text-[#6B6B6B]">
                  {hasTavilyKey
                    ? "Using your personal Tavily API key from localStorage."
                    : requiresTavily
                    ? "Free limit reached. Add your own Tavily API key below."
                    : `${quota.remaining} free starter searches remaining.`}
                </p>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1">
                {hasTavilyKey ? "Replace Tavily API Key" : "Personal Tavily API Key"}
              </label>
              <input
                type="password"
                autoComplete="off"
                value={tavilyApiKey}
                onChange={(e) => setTavilyApiKey(e.target.value)}
                placeholder={
                  hasTavilyKey ? "Leave blank to keep existing key" : "tvly-..."
                }
                className="w-full rounded-lg border border-[#E5E5E5] bg-[#FAF9F6] px-3 py-2 font-mono text-sm text-[#1C1917] placeholder:text-[#9CA3AF] focus:border-[#1C1917] focus:bg-white focus:outline-none transition"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[#6B6B6B] px-1">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#10A37F]" />
            <span>
              Your API keys and research history stay in your browser&apos;s{" "}
              <strong className="text-[#1C1917]">localStorage</strong> and are never persisted on
              the server.
            </span>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          {savedNotice && (
            <div className="flex items-center gap-2 rounded-xl border border-[#10A37F]/25 bg-[#10A37F]/10 px-4 py-2.5 text-xs font-medium text-[#0D8A6B]">
              <CheckCircle2 className="h-4 w-4" />
              Saved to localStorage.
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E5E5E5] bg-white px-4 py-2 text-sm font-medium text-[#57534E] hover:bg-[#F3F3F2] transition"
            >
              Close
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#1C1917] px-5 py-2 text-sm font-medium text-white hover:bg-[#2E2A27] transition"
            >
              Save Configuration
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
