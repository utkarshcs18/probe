"use client";

import React from "react";
import { Check, Loader2, Search, BookOpen, PenTool, Sparkles, AlertCircle } from "lucide-react";
import type { PipelineStages, StageName } from "@/types/research";

interface PipelineProgressProps {
  stages: PipelineStages;
  statusMessage: string;
  searchQuery?: string;
  scrapedUrl?: string;
}

const STAGE_ITEMS: { key: StageName; label: string; desc: string; icon: React.ReactNode }[] = [
  {
    key: "search",
    label: "1. Web Search",
    desc: "Tavily discovery",
    icon: <Search className="h-4 w-4" />,
  },
  {
    key: "reader",
    label: "2. Deep Reader",
    desc: "Full-page extraction",
    icon: <BookOpen className="h-4 w-4" />,
  },
  {
    key: "writer",
    label: "3. Report Writer",
    desc: "Structured synthesis",
    icon: <PenTool className="h-4 w-4" />,
  },
  {
    key: "critic",
    label: "4. AI Critic",
    desc: "Quality & score",
    icon: <Sparkles className="h-4 w-4" />,
  },
];

export default function PipelineProgress({
  stages,
  statusMessage,
  searchQuery,
  scrapedUrl,
}: PipelineProgressProps) {
  return (
    <div className="rounded-2xl border border-[#E6E1D6] bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
          Research Pipeline
        </span>
        {statusMessage && (
          <span className="text-xs text-[#1F4E46] font-medium">{statusMessage}</span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {STAGE_ITEMS.map((item) => {
          const state = stages[item.key];
          return (
            <div
              key={item.key}
              className={`rounded-xl border p-3.5 transition-all ${
                state === "running"
                  ? "border-[#1F4E46] bg-[#1F4E46]/[0.04] shadow-sm"
                  : state === "completed"
                  ? "border-[#1F4E46]/30 bg-[#FAF9F6]"
                  : state === "error"
                  ? "border-red-300 bg-red-50/50"
                  : "border-[#E6E1D6] bg-[#FAF9F6]/60 opacity-70"
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                    state === "running"
                      ? "bg-[#1F4E46] text-white"
                      : state === "completed"
                      ? "bg-[#1F4E46]/15 text-[#1F4E46]"
                      : state === "error"
                      ? "bg-red-100 text-red-700"
                      : "bg-[#E6E1D6]/60 text-[#57534E]"
                  }`}
                >
                  {state === "running" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : state === "completed" ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : state === "error" ? (
                    <AlertCircle className="h-3.5 w-3.5" />
                  ) : (
                    item.icon
                  )}
                </div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#8A847C]">
                  {state}
                </span>
              </div>
              <div className="text-sm font-semibold text-[#1C1917]">{item.label}</div>
              <div className="text-xs text-[#57534E]">{item.desc}</div>
            </div>
          );
        })}
      </div>

      {(searchQuery || scrapedUrl) && (
        <div className="flex flex-wrap gap-3 pt-1 text-xs text-[#57534E]">
          {searchQuery && (
            <div className="rounded-lg bg-[#F3F1EC] px-3 py-1.5">
              <span className="font-medium text-[#1C1917]">Query:</span>{" "}
              <span className="font-mono">{searchQuery}</span>
            </div>
          )}
          {scrapedUrl && (
            <div className="rounded-lg bg-[#F3F1EC] px-3 py-1.5 truncate max-w-full">
              <span className="font-medium text-[#1C1917]">Deep-read:</span>{" "}
              <a
                href={scrapedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-[#1F4E46] underline underline-offset-2"
              >
                {scrapedUrl}
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
