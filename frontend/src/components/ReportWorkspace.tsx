"use client";

import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy, Download, ExternalLink, Award, Globe } from "lucide-react";
import type { ResearchResult } from "@/types/research";

interface ReportWorkspaceProps {
  result: ResearchResult;
}

export default function ReportWorkspace({ result }: ReportWorkspaceProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(result.report);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleDownload() {
    const slug = result.topic
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    const content = `# ${result.topic}\n\n${result.report}\n\n---\n\n## Critic Review\n\n${result.feedback}\n`;
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug || "research-report"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Report Column */}
      <article className="lg:col-span-8 rounded-2xl border border-[#E6E1D6] bg-white shadow-[0_1px_3px_rgba(28,25,23,0.05)] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E1D6] bg-[#FAF9F6]/70 px-6 py-4">
          <div>
            <span className="font-mono text-[11px] uppercase tracking-wider text-[#8A847C]">
              Research Report • {result.model}
            </span>
            <h2 className="font-serif-editorial text-xl font-semibold text-[#1C1917] mt-0.5">
              {result.topic}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E1D6] bg-white px-3 py-1.5 text-xs font-medium text-[#57534E] hover:bg-[#F3F1EC] hover:text-[#1C1917] transition"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#1F4E46]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1F4E46] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#173B35] transition"
            >
              <Download className="h-3.5 w-3.5" />
              Export .md
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8 prose-report">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.report}</ReactMarkdown>
        </div>
      </article>

      {/* Right Rail: Critic & Sources */}
      <aside className="lg:col-span-4 space-y-5">
        {/* Critic Card */}
        <div className="rounded-2xl border border-[#E6E1D6] bg-white p-5 shadow-[0_1px_3px_rgba(28,25,23,0.05)] space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#B45309]/10 text-[#B45309]">
                <Award className="h-4 w-4" />
              </div>
              <h3 className="font-serif-editorial text-base font-semibold text-[#1C1917]">
                Critic Evaluation
              </h3>
            </div>
            {result.score !== null && (
              <span className="rounded-full bg-[#1F4E46]/10 px-3 py-1 font-mono text-xs font-semibold text-[#1F4E46]">
                {result.score}/10
              </span>
            )}
          </div>

          <div className="rounded-xl bg-[#FAF9F6] border border-[#E6E1D6] p-4 text-xs leading-relaxed text-[#57534E] whitespace-pre-wrap">
            {result.feedback}
          </div>
        </div>

        {/* Sources Card */}
        <div className="rounded-2xl border border-[#E6E1D6] bg-white p-5 shadow-[0_1px_3px_rgba(28,25,23,0.05)] space-y-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1F4E46]/10 text-[#1F4E46]">
              <Globe className="h-4 w-4" />
            </div>
            <h3 className="font-serif-editorial text-base font-semibold text-[#1C1917]">
              Sources ({result.sources.length})
            </h3>
          </div>

          <ul className="space-y-2.5">
            {result.sources.map((src, idx) => {
              const isDeepRead = src.url === result.scraped_url;
              return (
                <li
                  key={src.url}
                  className="rounded-xl border border-[#E6E1D6] bg-[#FAF9F6]/70 p-3 hover:border-[#D5CEC0] transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-[#1C1917] hover:text-[#1F4E46] line-clamp-2 inline-flex items-start gap-1"
                    >
                      <span>
                        {idx + 1}. {src.title}
                      </span>
                      <ExternalLink className="h-3 w-3 shrink-0 mt-0.5 text-[#8A847C]" />
                    </a>
                  </div>
                  {isDeepRead && (
                    <span className="mt-1.5 inline-block rounded-md bg-[#1F4E46]/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#1F4E46]">
                      Deep-read source
                    </span>
                  )}
                  <p className="mt-1 text-[11px] text-[#57534E] line-clamp-2">{src.snippet}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </aside>
    </div>
  );
}
