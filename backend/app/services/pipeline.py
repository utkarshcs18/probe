"""Async 4-stage Probe research pipeline supporting all BYOK LLM providers, Tavily, and chat history."""

import asyncio
from dataclasses import dataclass
import re
from typing import Any, AsyncIterator

from backend.app.services.llm import LLMProviderError, get_provider
from backend.app.services.tools import SearchToolError, scrape_url_async, tavily_search


@dataclass
class LLMConfig:
    provider: str
    api_key: str
    model: str | None = None
    custom_base_url: str | None = None


@dataclass
class HistoryTurn:
    topic: str
    report: str


async def _call_llm(
    cfg: LLMConfig,
    system_prompt: str,
    user_prompt: str,
) -> tuple[str, str]:
    provider = get_provider(cfg.provider)
    messages = [{"role": "user", "content": user_prompt}]
    if cfg.provider.lower() == "custom":
        return await provider.generate(  # type: ignore[call-arg]
            api_key=cfg.api_key,
            model=cfg.model or None,
            system_prompt=system_prompt,
            messages=messages,
            base_url=cfg.custom_base_url,
            provider_name="Custom OpenAI-Compatible",
        )
    return await provider.generate(
        api_key=cfg.api_key,
        model=cfg.model or None,
        system_prompt=system_prompt,
        messages=messages,
    )


def _extract_score(feedback: str) -> int | None:
    match = re.search(r"Score:\s*(\d{1,2})\s*/\s*10", feedback, re.IGNORECASE)
    if not match:
        return None
    val = int(match.group(1))
    return val if 0 <= val <= 10 else None


def _pick_best_url(results: list[dict[str, str]], llm_choice: str) -> tuple[str, str]:
    for item in results:
        if item["url"] in llm_choice:
            return item["url"], item["title"]
    if results:
        return results[0]["url"], results[0]["title"]
    return "", ""


def _format_history_context(history: list[HistoryTurn] | None) -> str:
    if not history:
        return ""
    trimmed = history[-3:]
    blocks = []
    for idx, turn in enumerate(trimmed, 1):
        blocks.append(
            f"[Previous Turn {idx}]\nTopic: {turn.topic}\nKey Findings / Report Excerpt:\n{turn.report[:1400]}"
        )
    return "\n\n".join(blocks)


async def run_research_pipeline_stream(
    topic: str,
    llm_cfg: LLMConfig,
    tavily_api_key: str,
    history: list[HistoryTurn] | None = None,
) -> AsyncIterator[dict[str, Any]]:
    """Run Search -> Reader -> Writer -> Critic and yield structured progress events."""
    history_context = _format_history_context(history)

    # Stage 1: Search
    yield {
        "type": "stage",
        "stage": "search",
        "status": "running",
        "message": "Formulating search query and gathering web sources...",
    }

    query_prompt = (
        f"Previous conversation context:\n{history_context}\n\n"
        f"Follow-up research request: {topic}\n"
        "Create one standalone, focused web search query resolving any references from the context."
        if history_context
        else f"Create one focused web search query to research: {topic}"
    )

    query_raw, _ = await _call_llm(
        llm_cfg,
        system_prompt="You generate concise, high-signal web search queries. Return only the search query text, no quotes.",
        user_prompt=query_prompt,
    )
    search_query = query_raw.strip().strip('"').strip("'")[:160] or topic

    sources = await asyncio.to_thread(tavily_search, search_query, tavily_api_key, 5)
    if not sources:
        raise SearchToolError("No web search results were found for this topic.", status_code=404)

    formatted_sources = "\n\n".join(
        f"[{i + 1}] {s['title']}\nURL: {s['url']}\nSnippet: {s['snippet']}"
        for i, s in enumerate(sources)
    )

    search_summary, _ = await _call_llm(
        llm_cfg,
        system_prompt="You are a meticulous research analyst. Summarize search results accurately with source URLs.",
        user_prompt=(
            f"Topic: {topic}\n\n"
            f"Search Results:\n{formatted_sources}\n\n"
            "Synthesize the key facts, recent developments, and source URLs into a clear research brief."
        ),
    )

    yield {
        "type": "stage",
        "stage": "search",
        "status": "completed",
        "data": {
            "query": search_query,
            "sources": sources,
            "summary": search_summary,
        },
    }

    # Stage 2: Reader
    yield {
        "type": "stage",
        "stage": "reader",
        "status": "running",
        "message": "Selecting the strongest source and reading full page content...",
    }

    target_url = sources[0]["url"] if sources else ""
    target_title = sources[0]["title"] if sources else ""

    scraped_raw = await scrape_url_async(target_url, max_chars=2500) if target_url else ""
    reader_notes, _ = await _call_llm(
        llm_cfg,
        system_prompt="You are a deep-reading research assistant. Extract concrete facts, data points, and nuances.",
        user_prompt=(
            f"Topic: {topic}\n"
            f"Source URL: {target_url}\n\n"
            f"Extracted Page Text:\n{scraped_raw}\n\n"
            "Summarize the most valuable deeper details from this page."
        ),
    )

    yield {
        "type": "stage",
        "stage": "reader",
        "status": "completed",
        "data": {
            "url": target_url,
            "title": target_title,
            "notes": reader_notes,
        },
    }

    # Stage 3: Writer
    yield {
        "type": "stage",
        "stage": "writer",
        "status": "running",
        "message": "Drafting structured research report...",
    }

    research_combined = (
        (f"PRIOR CONVERSATION CONTEXT:\n{history_context}\n\n" if history_context else "")
        + f"SEARCH SYNTHESIS:\n{search_summary}\n\n"
        + f"DEEP SOURCE NOTES ({target_url}):\n{reader_notes}\n\n"
        + "SOURCE URLS:\n"
        + "\n".join(f"- {s['title']}: {s['url']}" for s in sources)
    )

    report, model_used = await _call_llm(
        llm_cfg,
        system_prompt="You are an expert research writer. Write clear, structured, factual, and insightful Markdown reports.",
        user_prompt=(
            f"Write a detailed research report on the topic below.\n\n"
            f"Topic: {topic}\n\n"
            f"Research Gathered:\n{research_combined}\n\n"
            "Structure the report in Markdown with these exact sections:\n"
            "## Introduction\n"
            "## Key Findings\n(minimum 3 well-explained points with subheadings or bullets)\n"
            "## Conclusion\n"
            "## Sources\n(list all relevant URLs as Markdown links)\n\n"
            "If prior conversation context is present, build directly upon it without repeating basics. Be detailed, factual, and objective."
        ),
    )

    yield {
        "type": "stage",
        "stage": "writer",
        "status": "completed",
        "data": {
            "report": report,
            "model": model_used,
        },
    }

    # Stage 4: Critic
    yield {
        "type": "stage",
        "stage": "critic",
        "status": "running",
        "message": "Critiquing report rigor, structure, and completeness...",
    }

    feedback, _ = await _call_llm(
        llm_cfg,
        system_prompt="You are a sharp and constructive research critic. Be honest, specific, and grounded.",
        user_prompt=(
            "Review the research report below and evaluate it strictly.\n\n"
            f"Report:\n{report}\n\n"
            "Respond in this exact format:\n\n"
            "Score: X/10\n\n"
            "Strengths:\n"
            "- ...\n"
            "- ...\n\n"
            "Areas to Improve:\n"
            "- ...\n"
            "- ...\n\n"
            "One line verdict:\n"
            "..."
        ),
    )

    score = _extract_score(feedback)

    yield {
        "type": "stage",
        "stage": "critic",
        "status": "completed",
        "data": {
            "feedback": feedback,
            "score": score,
        },
    }

    yield {
        "type": "done",
        "data": {
            "topic": topic,
            "query": search_query,
            "sources": sources,
            "scraped_url": target_url,
            "scraped_title": target_title,
            "reader_notes": reader_notes,
            "report": report,
            "feedback": feedback,
            "score": score,
            "model": model_used,
        },
    }


async def run_research_pipeline(
    topic: str,
    llm_cfg: LLMConfig,
    tavily_api_key: str,
    history: list[HistoryTurn] | None = None,
) -> dict[str, Any]:
    """Non-streaming wrapper returning the final pipeline result."""
    final_data: dict[str, Any] = {}
    async for event in run_research_pipeline_stream(topic, llm_cfg, tavily_api_key, history=history):
        if event.get("type") == "done":
            final_data = event["data"]
    return final_data
