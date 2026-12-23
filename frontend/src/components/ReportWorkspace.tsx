"use client";

import React, { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Award,
  Globe,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import type { ResearchResult } from "@/types/research";

interface ReportWorkspaceProps {
  result: ResearchResult;
}

interface ParsedCritic {
  score: number | null;
  strengths: string[];
  improvements: string[];
  verdict: string;
}

function cleanLine(line: string): string {
  return line
    .replace(/^[-*•\d.)]+\s*/, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

function parseCriticFeedback(feedback: string, fallbackScore: number | null): ParsedCritic {
  const lines = feedback.split(/\r?\n/);
  let score = fallbackScore;
  const strengths: string[] = [];
  const improvements: string[] = [];
  const verdictLines: string[] = [];
  let section: "none" | "strengths" | "improvements" | "verdict" = "none";

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    const stripped = line.replace(/\*\*/g, "").trim();
    const scoreMatch = stripped.match(/^Score:\s*(\d{1,2})\s*\/\s*10/i);
    if (scoreMatch) {
      score = Number(scoreMatch[1]);
      continue;
    }

    if (/^Strengths:?$/i.test(stripped)) {
      section = "strengths";
      continue;
    }
    if (/^Areas to Improve:?$/i.test(stripped)) {
      section = "improvements";
      continue;
    }
    if (/^(One[- ]line )?Verdict:?/i.test(stripped)) {
      section = "verdict";
      const inlineVerdict = stripped.replace(/^(One[- ]line )?Verdict:?\s*/i, "").trim();
      if (inlineVerdict) verdictLines.push(cleanLine(inlineVerdict));
      continue;
    }

    const cleaned = cleanLine(line);
    if (!cleaned) continue;

    if (section === "strengths") strengths.push(cleaned);
    else if (section === "improvements") improvements.push(cleaned);
    else if (section === "verdict") verdictLines.push(cleaned);
  }

  return {
    score,
    strengths,
    improvements,
    verdict: verdictLines.join(" "),
  };
}

export default function ReportWorkspace({ result }: ReportWorkspaceProps) {
  const [copied, setCopied] = useState(false);

  const critic = useMemo(
    () => parseCriticFeedback(result.feedback, result.score),
    [result.feedback, result.score]
  );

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

  const hasStructuredCritic =
    critic.strengths.length > 0 || critic.improvements.length > 0 || Boolean(critic.verdict);
  const scorePct = critic.score !== null ? Math.min(100, Math.max(0, critic.score * 10)) : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Report Column */}
      <article className="lg:col-span-8 rounded-2xl border border-[#ECEAF4] bg-white shadow-[0_1px_3px_rgba(28,25,23,0.05)] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEAF4] bg-[#FFFBFD] px-5 sm:px-6 py-4">
          <div className="min-w-0">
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E1D6] bg-white px-3 py-1.5 text-xs font-medium text-[#57534E] hover:bg-[#FDF2F8] hover:text-[#1C1917] transition"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#10A37F]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#DB2777] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#BE185D] transition"
            >
              <Download className="h-3.5 w-3.5" />
              Export .md
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-8 prose-report">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.report}</ReactMarkdown>
        </div>
      </article>

      {/* Right Rail: Structured Critic & Sources */}
      <aside className="lg:col-span-4 space-y-5">
        {/* Structured Critic Card */}
        <div className="rounded-2xl border border-[#ECEAF4] bg-white p-5 shadow-[0_1px_3px_rgba(28,25,23,0.05)] space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FCE7F3] text-[#DB2777]">
                <Award className="h-4 w-4" />
              </div>
              <h3 className="font-serif-editorial text-base font-semibold text-[#1C1917]">
                Critic Evaluation
              </h3>
            </div>
            {critic.score !== null && (
              <span className="rounded-full bg-[#FCE7F3] px-3 py-1 font-mono text-xs font-semibold text-[#DB2777]">
                {critic.score}/10
              </span>
            )}
          </div>

          {critic.score !== null && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F3E2EC]">
              <div
                className="h-full rounded-full bg-[#DB2777] transition-all"
                style={{ width: `${scorePct}%` }}
              />
            </div>
          )}

          {hasStructuredCritic ? (
            <div className="space-y-3.5">
              {critic.strengths.length > 0 && (
                <div className="rounded-xl border border-[#D1FAE5] bg-[#ECFDF5]/60 p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#065F46]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Strengths
                  </div>
                  <ul className="space-y-1.5">
                    {critic.strengths.map((item, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 text-xs leading-relaxed text-[#1F2937]"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#10A37F]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {critic.improvements.length > 0 && (
                <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB]/80 p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#92400E]">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Areas to Improve
                  </div>
                  <ul className="space-y-1.5">
                    {critic.improvements.map((item, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 text-xs leading-relaxed text-[#1F2937]"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D97706]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {critic.verdict && (
                <div className="rounded-xl border border-[#F3E2EC] bg-[#FFFBFD] p-3.5 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#DB2777]">
                    Verdict
                  </div>
                  <p className="text-xs leading-relaxed text-[#374151]">{critic.verdict}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl bg-[#FAF9F6] border border-[#E6E1D6] p-4 text-xs leading-relaxed text-[#57534E] whitespace-pre-wrap">
              {result.feedback}
            </div>
          )}
        </div>

        {/* Sources Card */}
        <div className="rounded-2xl border border-[#ECEAF4] bg-white p-5 shadow-[0_1px_3px_rgba(28,25,23,0.05)] space-y-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FCE7F3] text-[#DB2777]">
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
                  className="rounded-xl border border-[#ECEAF4] bg-[#FFFBFD] p-3 hover:border-[#F9A8D4] transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-[#1C1917] hover:text-[#DB2777] line-clamp-2 inline-flex items-start gap-1"
                    >
                      <span>
                        {idx + 1}. {src.title}
                      </span>
                      <ExternalLink className="h-3 w-3 shrink-0 mt-0.5 text-[#8A847C]" />
                    </a>
                  </div>
                  {isDeepRead && (
                    <span className="mt-1.5 inline-block rounded-md bg-[#FCE7F3] px-2 py-0.5 font-mono text-[10px] font-medium text-[#DB2777]">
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
