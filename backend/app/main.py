"""FastAPI server for Probe (localStorage BYOK + per-user Tavily starter quota)."""

from collections import defaultdict, deque
import json
import logging
import time
from typing import Any, AsyncIterator

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from backend.app.core.config import Settings, get_settings
from backend.app.core.security import (
    UserKeys,
    clear_user_keys,
    get_or_create_session_id,
    hash_client_ip,
    mask_key,
    read_user_keys,
    write_user_keys,
)
from backend.app.services.llm import LLMProviderError
from backend.app.services.pipeline import (
    HistoryTurn,
    LLMConfig,
    run_research_pipeline,
    run_research_pipeline_stream,
)
from backend.app.services.storage import QuotaStore
from backend.app.services.tools import SearchToolError

logger = logging.getLogger(__name__)

SUPPORTED_PROVIDERS = {"openai", "gemini", "anthropic", "custom"}


class KeysUpdateRequest(BaseModel):
    llm_provider: str | None = Field(default=None)
    llm_api_key: str | None = Field(default=None)
    llm_model: str | None = Field(default=None)
    custom_base_url: str | None = Field(default=None)
    tavily_api_key: str | None = Field(default=None)
    clear_llm_key: bool = Field(default=False)
    clear_tavily_key: bool = Field(default=False)


class HistoryItem(BaseModel):
    topic: str = Field(..., max_length=500)
    report: str = Field(..., max_length=12000)


class ResearchRequest(BaseModel):
    topic: str = Field(..., min_length=2, max_length=500)
    history: list[HistoryItem] = Field(default_factory=list, max_length=5)


def _extract_keys_from_request(request: Request, settings: Settings) -> UserKeys:
    """Read transient BYOK keys from request headers (localStorage mode) or fallback cookie."""
    cookie_keys = read_user_keys(request, settings)
    header_provider = (request.headers.get("x-llm-provider") or "").strip().lower()
    header_llm_key = (request.headers.get("x-llm-key") or "").strip()
    header_model = (request.headers.get("x-llm-model") or "").strip()
    header_base_url = (request.headers.get("x-custom-base-url") or "").strip()
    header_tavily_key = (request.headers.get("x-tavily-key") or "").strip()

    return UserKeys(
        llm_provider=header_provider or cookie_keys.llm_provider or "openai",
        llm_api_key=header_llm_key or cookie_keys.llm_api_key,
        llm_model=header_model or cookie_keys.llm_model,
        custom_base_url=header_base_url or cookie_keys.custom_base_url,
        tavily_api_key=header_tavily_key or cookie_keys.tavily_api_key,
    )


def _build_session_payload(
    settings: Settings,
    quota_store: QuotaStore,
    session_id: str,
    ip_hash: str,
    keys: UserKeys,
) -> dict[str, Any]:
    used = quota_store.get_used_count(session_id, ip_hash)
    free_limit = settings.tavily_free_limit
    remaining = max(0, free_limit - used)
    has_user_tavily = bool(keys.tavily_api_key)
    has_server_tavily = settings.has_server_tavily_key
    limit_reached = remaining <= 0 or not has_server_tavily

    return {
        "byok": {
            "llm_provider": keys.llm_provider or "openai",
            "llm_model": keys.llm_model,
            "custom_base_url": keys.custom_base_url,
            "has_llm_key": bool(keys.llm_api_key),
            "llm_key_preview": mask_key(keys.llm_api_key),
            "has_tavily_key": has_user_tavily,
            "tavily_key_preview": mask_key(keys.tavily_api_key),
        },
        "quota": {
            "free_limit": free_limit,
            "used": used,
            "remaining": remaining,
            "limit_reached": limit_reached,
            "has_server_tavily_key": has_server_tavily,
            "using_personal_tavily_key": has_user_tavily,
            "requires_user_tavily_key": limit_reached and not has_user_tavily,
        },
    }


def _resolve_credentials(
    settings: Settings,
    quota_store: QuotaStore,
    session_id: str,
    ip_hash: str,
    keys: UserKeys,
) -> tuple[LLMConfig, str, bool]:
    """Validate BYOK LLM key and resolve Tavily key (user's key or server starter quota)."""
    if not keys.llm_api_key:
        raise LLMProviderError(
            "Please add your own LLM API key in API Keys before starting research.",
            status_code=400,
        )

    provider = (keys.llm_provider or "openai").lower()
    if provider not in SUPPORTED_PROVIDERS:
        raise LLMProviderError(f"Unsupported LLM provider: {provider}", status_code=400)

    if provider == "custom" and not keys.custom_base_url:
        raise LLMProviderError(
            "Custom provider Base URL (https://...) is required.",
            status_code=400,
        )

    llm_cfg = LLMConfig(
        provider=provider,
        api_key=keys.llm_api_key,
        model=keys.llm_model or None,
        custom_base_url=keys.custom_base_url or None,
    )

    if keys.tavily_api_key:
        return llm_cfg, keys.tavily_api_key, False

    if not settings.has_server_tavily_key:
        raise SearchToolError(
            "No starter Tavily key is configured on the server. Please add your own Tavily API key.",
            status_code=402,
        )

    allowed, _ = quota_store.consume_free_search(
        session_id=session_id,
        ip_hash=ip_hash,
        free_limit=settings.tavily_free_limit,
    )
    if not allowed:
        raise SearchToolError(
            f"You have reached the {settings.tavily_free_limit} free Tavily searches. "
            "Please add your own Tavily API key to continue.",
            status_code=402,
        )

    return llm_cfg, settings.tavily_api_key, True


def create_app() -> FastAPI:
    settings = get_settings()
    quota_store = QuotaStore(settings.database_path)
    rate_buckets: dict[str, deque[float]] = defaultdict(deque)

    def _is_rate_limited(ip_hash: str) -> bool:
        now = time.monotonic()
        bucket = rate_buckets[ip_hash]
        while bucket and now - bucket[0] > 60.0:
            bucket.popleft()
        if len(bucket) >= settings.rate_limit_per_minute:
            return True
        bucket.append(now)
        return False

    app = FastAPI(
        title="Probe API",
        version="1.0.0",
        description="Multi-agent BYOK research pipeline with localStorage keys/history and starter Tavily quota.",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=[
            "Content-Type",
            "X-LLM-Provider",
            "X-LLM-Key",
            "X-LLM-Model",
            "X-Custom-Base-Url",
            "X-Tavily-Key",
        ],
    )

    @app.middleware("http")
    async def security_headers_middleware(request: Request, call_next: Any) -> Response:
        resp: Response = await call_next(request)
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["X-Frame-Options"] = "DENY"
        if request.url.path.startswith("/api/"):
            resp.headers.setdefault("Cache-Control", "no-store")
        return resp

    @app.get("/api/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/session")
    async def get_session(request: Request, response: Response) -> dict[str, Any]:
        session_id = get_or_create_session_id(request, response, settings)
        ip_hash = hash_client_ip(request, settings)
        if _is_rate_limited(ip_hash):
            return JSONResponse(
                status_code=429,
                content={"code": "RATE_LIMITED", "detail": "Too many requests. Please wait a minute."},
            )
        keys = _extract_keys_from_request(request, settings)
        return _build_session_payload(settings, quota_store, session_id, ip_hash, keys)

    @app.post("/api/session/keys")
    async def save_session_keys(
        payload: KeysUpdateRequest,
        request: Request,
        response: Response,
    ) -> dict[str, Any]:
        session_id = get_or_create_session_id(request, response, settings)
        ip_hash = hash_client_ip(request, settings)
        current = read_user_keys(request, settings)

        if payload.llm_provider is not None:
            provider = payload.llm_provider.strip().lower()
            if provider not in SUPPORTED_PROVIDERS:
                return JSONResponse(  # type: ignore[return-value]
                    status_code=400,
                    content={"detail": f"Unsupported provider: {provider}"},
                )
            current.llm_provider = provider

        if payload.clear_llm_key:
            current.llm_api_key = ""
        elif payload.llm_api_key is not None and payload.llm_api_key.strip():
            current.llm_api_key = payload.llm_api_key.strip()

        if payload.llm_model is not None:
            current.llm_model = payload.llm_model.strip()

        if payload.custom_base_url is not None:
            current.custom_base_url = payload.custom_base_url.strip()

        if payload.clear_tavily_key:
            current.tavily_api_key = ""
        elif payload.tavily_api_key is not None and payload.tavily_api_key.strip():
            current.tavily_api_key = payload.tavily_api_key.strip()

        write_user_keys(response, current, settings)
        return _build_session_payload(settings, quota_store, session_id, ip_hash, current)

    @app.delete("/api/session/keys")
    async def delete_session_keys(request: Request, response: Response) -> dict[str, Any]:
        session_id = get_or_create_session_id(request, response, settings)
        ip_hash = hash_client_ip(request, settings)
        clear_user_keys(response, settings)
        return _build_session_payload(settings, quota_store, session_id, ip_hash, UserKeys())

    @app.post("/api/research")
    async def research(
        payload: ResearchRequest,
        request: Request,
        response: Response,
    ) -> JSONResponse:
        session_id = get_or_create_session_id(request, response, settings)
        ip_hash = hash_client_ip(request, settings)
        if _is_rate_limited(ip_hash):
            return JSONResponse(
                status_code=429,
                content={"code": "RATE_LIMITED", "detail": "Too many requests. Please wait a minute."},
            )
        keys = _extract_keys_from_request(request, settings)
        topic = payload.topic.strip()

        if len(topic) > settings.max_topic_length:
            return JSONResponse(
                status_code=400,
                content={"detail": f"Topic must be under {settings.max_topic_length} characters."},
            )

        history_turns = [HistoryTurn(topic=h.topic, report=h.report) for h in payload.history]

        try:
            llm_cfg, tavily_key, _ = _resolve_credentials(
                settings, quota_store, session_id, ip_hash, keys
            )
            result = await run_research_pipeline(
                topic, llm_cfg, tavily_key, history=history_turns
            )
        except LLMProviderError as exc:
            return JSONResponse(
                status_code=exc.status_code,
                content={"code": "LLM_ERROR", "detail": str(exc)},
            )
        except SearchToolError as exc:
            code = "TAVILY_LIMIT_REACHED" if exc.status_code == 402 else "SEARCH_ERROR"
            return JSONResponse(
                status_code=exc.status_code,
                content={"code": code, "detail": str(exc)},
            )

        session_info = _build_session_payload(settings, quota_store, session_id, ip_hash, keys)
        return JSONResponse(content={**result, "session": session_info})

    @app.post("/api/research/stream")
    async def research_stream(payload: ResearchRequest, request: Request) -> Response:
        temp_resp = Response()
        session_id = get_or_create_session_id(request, temp_resp, settings)
        ip_hash = hash_client_ip(request, settings)
        if _is_rate_limited(ip_hash):
            return JSONResponse(
                status_code=429,
                content={"code": "RATE_LIMITED", "detail": "Too many requests. Please wait a minute."},
            )
        keys = _extract_keys_from_request(request, settings)
        topic = payload.topic.strip()

        if len(topic) > settings.max_topic_length:
            return JSONResponse(
                status_code=400,
                content={
                    "code": "INVALID_TOPIC",
                    "detail": f"Topic must be under {settings.max_topic_length} characters.",
                },
            )

        history_turns = [HistoryTurn(topic=h.topic, report=h.report) for h in payload.history]

        try:
            llm_cfg, tavily_key, _ = _resolve_credentials(
                settings, quota_store, session_id, ip_hash, keys
            )
        except LLMProviderError as exc:
            return JSONResponse(
                status_code=exc.status_code,
                content={
                    "code": "LLM_KEY_REQUIRED" if exc.status_code == 400 else "LLM_ERROR",
                    "detail": str(exc),
                },
            )
        except SearchToolError as exc:
            code = "TAVILY_LIMIT_REACHED" if exc.status_code == 402 else "SEARCH_ERROR"
            return JSONResponse(
                status_code=exc.status_code,
                content={"code": code, "detail": str(exc)},
            )

        async def event_generator() -> AsyncIterator[str]:
            try:
                async for event in run_research_pipeline_stream(
                    topic, llm_cfg, tavily_key, history=history_turns
                ):
                    if event.get("type") == "done":
                        event["session"] = _build_session_payload(
                            settings, quota_store, session_id, ip_hash, keys
                        )
                    yield f"data: {json.dumps(event)}\n\n"
            except (LLMProviderError, SearchToolError) as exc:
                err_event = {
                    "type": "error",
                    "code": "PIPELINE_ERROR",
                    "detail": str(exc),
                }
                yield f"data: {json.dumps(err_event)}\n\n"
            except Exception as exc:
                logger.exception("Unexpected error during research stream")
                err_event = {
                    "type": "error",
                    "code": "INTERNAL_ERROR",
                    "detail": f"Unexpected pipeline error: {exc}",
                }
                yield f"data: {json.dumps(err_event)}\n\n"

        stream_resp = StreamingResponse(
            event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )
        for header_name, header_val in temp_resp.raw_headers:
            if header_name.lower() == b"set-cookie":
                stream_resp.raw_headers.append((header_name, header_val))
        return stream_resp

    return app


app = create_app()
