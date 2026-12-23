"use client";

import React, { useEffect, useState } from "react";
import {
  Lock,
  ShieldCheck,
  Trash2,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { maskKey } from "@/lib/storage";
import type { LLMProvider, LocalByokConfig, QuotaStatus } from "@/types/research";

interface SettingsPanelProps {
  config: LocalByokConfig;
  onSaveConfig: (next: LocalByokConfig) => void;
  quota: QuotaStatus | null;
  highlightTavily?: boolean;
  section?: "llm" | "tavily";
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
    defaultModel: "llama-3.3-70b-versatile",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    placeholderKey: "gsk_... or sk-...",
  },
};

export default function SettingsPanel({
  config,
  onSaveConfig,
  quota,
  highlightTavily = false,
  section = "llm",
}: SettingsPanelProps) {
  const [provider, setProvider] = useState<LLMProvider>(config.llmProvider || "openai");
  const [llmModel, setLlmModel] = useState(config.llmModel || "");
  const [customBaseUrl, setCustomBaseUrl] = useState(config.customBaseUrl || "");
  const [llmApiKey, setLlmApiKey] = useState("");
  const [tavilyApiKey, setTavilyApiKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setProvider(config.llmProvider || "openai");
    setLlmModel(config.llmModel || "");
    setCustomBaseUrl(config.customBaseUrl || "");
  }, [config]);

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

    if (provider === "custom" && !llmModel.trim()) {
      setError("Please enter the exact Model ID for your Custom provider (e.g. llama-3.3-70b-versatile).");
      return;
    }

    if (
      provider === "custom" &&
      ["groq", "together", "openrouter", "fireworks"].includes(llmModel.trim().toLowerCase())
    ) {
      setError(
        `"${llmModel.trim()}" is the provider name, not a Model ID. Enter a model like llama-3.3-70b-versatile.`
      );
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
    setTimeout(() => setSavedNotice(false), 2500);
  }

  function handleClearSingle(target: "llm" | "tavily") {
    const next: LocalByokConfig = {
      ...config,
      ...(target === "llm" ? { llmApiKey: "" } : { tavilyApiKey: "" }),
    };
    onSaveConfig(next);
  }

  return (
    <div className="mx-auto w-full max-w-2xl py-10 px-5 sm:px-8 space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-[#1C1917]">
          Settings &amp; API Keys
        </h2>
        <p className="text-sm text-[#57534E] mt-1">
          Configure your BYOK LLM provider and Tavily search key. Saved strictly in your
          browser&apos;s localStorage.
        </p>
      </div>

      {!hasTavilyKey && (highlightTavily || requiresTavily) && (
        <div className="flex items-start gap-3 rounded-xl border border-[#D97706]/40 bg-[#FEF3C7]/70 px-4 py-3.5 text-sm text-[#92400E]">
          <AlertTriangle className="h-5 w-5 shrink-0 text-[#D97706] mt-0.5" />
          <div>
            <p className="font-semibold">Tavily free limit reached</p>
            <p className="mt-0.5 text-[13px] leading-relaxed">
              You have used all {quota?.free_limit ?? 10} starter searches. Add your own Tavily
              API key below to continue researching.
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        {/* LLM Provider Card */}
        {section === "llm" && (
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
              1. LLM Provider (BYOK)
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
                  className="text-xs text-[#9CA3AF] hover:text-red-600 transition"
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
                  className={`rounded-xl border px-3.5 py-3 text-left transition-all cursor-pointer ${
                    active
                      ? "border-[#DB2777] bg-[#DB2777] text-white shadow-sm"
                      : "border-[#F3E2EC] bg-[#FFFBFD] text-[#1C1917] hover:border-[#F9A8D4] hover:bg-[#FDF2F8]"
                  }`}
                >
                  <div className="text-sm font-semibold">{meta.label}</div>
                  <div
                    className={`text-xs mt-0.5 truncate ${
                      active ? "text-white/80" : "text-[#57534E]"
                    }`}
                  >
                    {meta.short}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {provider === "custom" ? "Model ID (Required)" : "Model"}
              </label>
              <input
                type="text"
                value={llmModel}
                onChange={(e) => setLlmModel(e.target.value)}
                placeholder={PROVIDER_META[provider].defaultModel}
                className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAF9F6] px-3 py-2 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#111827] focus:bg-white focus:outline-none transition"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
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
                className={`w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none transition ${
                  provider === "custom"
                    ? "bg-[#FAF9F6] text-[#111827] focus:border-[#111827] focus:bg-white"
                    : "bg-[#F3F4F6] text-[#6B7280] cursor-default"
                }`}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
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
              className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAF9F6] px-3 py-2 font-mono text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#111827] focus:bg-white focus:outline-none transition"
            />
          </div>
        </div>
        )}

        {/* Tavily Card */}
        {section === "tavily" && (
        <div
          className={`rounded-2xl border bg-white p-5 space-y-3.5 shadow-2xs transition ${
            highlightTavily || requiresTavily
              ? "border-[#D97706] ring-2 ring-[#D97706]/15"
              : "border-[#E5E7EB]"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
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
                  className="text-xs text-[#9CA3AF] hover:text-red-600 transition"
                  title="Remove saved Tavily key"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {quota && (
            <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#111827]">Starter Tavily Search Quota</span>
                <span className="font-mono text-[#6B7280]">
                  {quota.used} / {quota.free_limit} used
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
                <div
                  className={`h-full transition-all ${
                    quota.limit_reached ? "bg-[#D97706]" : "bg-[#10A37F]"
                  }`}
                  style={{ width: `${usedPct}%` }}
                />
              </div>
              <p className="text-[11px] text-[#6B7280]">
                {hasTavilyKey
                  ? "Using your personal Tavily API key from localStorage."
                  : requiresTavily
                  ? "Free limit reached. Add your own Tavily API key below."
                  : `${quota.remaining} free starter searches remaining.`}
              </p>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {hasTavilyKey ? "Replace Tavily API Key" : "Personal Tavily API Key"}
            </label>
            <input
              type="password"
              autoComplete="off"
              value={tavilyApiKey}
              onChange={(e) => setTavilyApiKey(e.target.value)}
              placeholder={hasTavilyKey ? "Leave blank to keep existing key" : "tvly-..."}
              className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAF9F6] px-3 py-2 font-mono text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#111827] focus:bg-white focus:outline-none transition"
            />
          </div>
        </div>
        )}

        <div className="flex items-center gap-2 text-xs text-[#6B7280]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#10A37F]" />
          <span>
            Keys and research history are stored only in your browser&apos;s{" "}
            <strong className="text-[#111827]">localStorage</strong> and never persisted on the
            server.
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
            Configuration saved to localStorage.
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            className="w-full sm:w-auto rounded-xl bg-[#DB2777] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#BE185D] transition"
          >
            Save Configuration
          </button>
        </div>
      </form>
    </div>
  );
}
