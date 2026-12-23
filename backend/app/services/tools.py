"""Web search (Tavily) and safe URL scraping tools."""

import ipaddress
import socket
from typing import Any
from urllib.parse import urlparse

from bs4 import BeautifulSoup
import httpx
import requests
from tavily import TavilyClient

_MAX_SCRAPE_BYTES = 1_000_000  # 1 MB cap to prevent memory bloat on large pages


class SearchToolError(Exception):
    """Raised when Tavily search fails or credentials are invalid."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def tavily_search(query: str, api_key: str, max_results: int = 5) -> list[dict[str, str]]:
    """Execute a Tavily search using the given API key and return normalized results."""
    if not api_key or not api_key.strip():
        raise SearchToolError("Tavily API key is missing.", status_code=401)

    try:
        client = TavilyClient(api_key=api_key.strip())
        response: dict[str, Any] = client.search(query=query, max_results=max_results)
    except Exception as exc:
        msg = str(exc).lower()
        if "unauthorized" in msg or "invalid" in msg or "401" in msg or "api key" in msg:
            raise SearchToolError("Invalid Tavily API key.", status_code=401) from exc
        if "429" in msg or "rate limit" in msg or "quota" in msg or "limit" in msg:
            raise SearchToolError("Tavily API rate limit or quota exceeded.", status_code=429) from exc
        raise SearchToolError(f"Tavily search failed: {exc}", status_code=502) from exc

    raw_results = response.get("results") or response.get("result") or []
    normalized: list[dict[str, str]] = []
    for item in raw_results:
        url = str(item.get("url") or "").strip()
        if not url:
            continue
        normalized.append(
            {
                "title": str(item.get("title") or "Untitled").strip(),
                "url": url,
                "snippet": str(item.get("content") or "").strip()[:400],
            }
        )
    return normalized


def _is_safe_public_url(url: str) -> bool:
    """Block non-HTTP(S) schemes and private/loopback/link-local addresses (SSRF guard)."""
    try:
        parsed = urlparse(url.strip())
    except ValueError:
        return False

    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        return False

    host = parsed.hostname.lower()
    if host in {"localhost", "0.0.0.0", "169.254.169.254"}:
        return False

    try:
        addr_info = socket.getaddrinfo(host, None)
    except socket.gaierror:
        return False

    for info in addr_info:
        ip_str = info[4][0]
        try:
            ip_obj = ipaddress.ip_address(ip_str)
        except ValueError:
            return False
        if (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
        ):
            return False

    return True


def _extract_clean_text(html: str, max_chars: int) -> str:
    soup = BeautifulSoup(html[:_MAX_SCRAPE_BYTES], "html.parser")
    for tag in soup(["script", "style", "nav", "footer", "aside", "noscript"]):
        tag.decompose()
    text = soup.get_text(separator=" ", strip=True)
    return text[:max_chars] if text else "No readable text found on page."


async def scrape_url_async(url: str, max_chars: int = 3500) -> str:
    """Async SSRF-safe scraping with timeout and response size cap."""
    if not _is_safe_public_url(url):
        return "Skipped URL: address is not a valid public HTTP(S) endpoint."

    try:
        async with httpx.AsyncClient(
            timeout=10.0,
            follow_redirects=True,
            headers={"User-Agent": "Probe-ResearchBot/1.0"},
        ) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            if not _is_safe_public_url(str(resp.url)):
                return "Skipped URL: redirect target is not a public endpoint."
            return _extract_clean_text(resp.text, max_chars)
    except Exception as exc:
        return f"Could not scrape URL: {exc}"


def scrape_url(url: str, max_chars: int = 3500) -> str:
    """Scrape and return clean text content from a public URL for deeper reading."""
    if not _is_safe_public_url(url):
        return "Skipped URL: address is not a valid public HTTP(S) endpoint."

    try:
        resp = requests.get(
            url,
            timeout=10,
            headers={"User-Agent": "Probe-ResearchBot/1.0"},
            allow_redirects=True,
        )
        resp.raise_for_status()
        if not _is_safe_public_url(resp.url):
            return "Skipped URL: redirect target is not a public endpoint."
        return _extract_clean_text(resp.text, max_chars)
    except Exception as exc:
        return f"Could not scrape URL: {exc}"
