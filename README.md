# Probe — Multi-Agent BYOK Research Studio

Probe is a four-stage AI research pipeline (**Search → Reader → Writer → Critic**) built with FastAPI, Next.js, and Tavily.

```mermaid
flowchart LR
    T[Topic] --> S[1. Web Search<br/>Tavily]
    S --> R[2. Deep Reader<br/>SSRF-Safe Scraper]
    S --> W[3. Report Writer<br/>Markdown]
    R --> W
    W --> C[4. AI Critic<br/>Score + Feedback]
```

## Key Features

- **Bring Your Own Key (BYOK)**: Supports OpenAI, Google Gemini, Anthropic Claude, and Custom OpenAI-compatible HTTPS endpoints.
- **Starter Tavily Quota + BYOK Fallback**: The host provides a configurable number of free starter Tavily searches (`TAVILY_FREE_LIMIT`). Once a user reaches that limit, the app prompts them to add their own Tavily API key.
- **Zero-Leak Key Isolation**: User API keys are encrypted with `SESSION_SECRET` (Fernet) inside an `HttpOnly`, `SameSite=Lax` cookie (`probe_byok`) scoped strictly to that user's browser session. Keys are never stored in any database, never logged, and never returned in API responses (only masked previews).
- **Live Streaming Pipeline**: Real-time Server-Sent Events (SSE) progress across all 4 stages, Markdown report copy/export (`.md`), and Critic scoring.

## Project Structure

```
.
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI server, SSE streaming, BYOK & quota endpoints
│   │   ├── core/
│   │   │   ├── config.py        # Environment settings
│   │   │   └── security.py      # Signed session IDs & encrypted HttpOnly BYOK cookies
│   │   └── services/
│   │       ├── storage.py       # SQLite per-user Tavily starter quota tracking
│   │       ├── pipeline.py      # 4-stage async research pipeline
│   │       ├── tools.py         # Tavily search & SSRF-protected URL scraper
│   │       └── llm/             # OpenAI, Gemini, Anthropic, Custom BYOK adapters
│   ├── tests/                   # Pytest suite
│   ├── main.py                  # Uvicorn entrypoint
│   ├── .env.example             # Backend-only env template
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/                    # Next.js (App Router, Tailwind CSS, off-white editorial UI)
│   ├── src/
│   │   ├── app/                 # Layout, globals, main studio page
│   │   ├── components/          # ApiKeyModal, PipelineProgress, ReportWorkspace
│   │   └── types/               # Shared TypeScript interfaces
│   ├── next.config.ts           # Proxies /api/* to BACKEND_URL
│   ├── .env.example
│   └── Dockerfile
├── docker-compose.yml
└── .env.example
```

## Environment Variables

Copy `.env.example` to `.env` before running:

| Variable | Description | Default |
|---|---|---|
| `ENVIRONMENT` | `development` or `production` | `development` |
| `SESSION_SECRET` | 32+ char secret for signing sessions & encrypting BYOK cookies (required in production) | Ephemeral dev secret |
| `TAVILY_API_KEY` | Host starter Tavily API key for free searches | `""` |
| `TAVILY_FREE_LIMIT` | Free Tavily searches per user before requiring their own key | `10` |
| `COOKIE_SECURE` | Set `true` when serving over HTTPS in production | `false` |
| `DATABASE_PATH` | SQLite path for anonymous Tavily usage counts (no keys stored) | `backend/data/probe.db` |
| `CORS_ORIGINS` | Comma-separated allowed origins | `http://localhost:3000,http://127.0.0.1:3000` |
| `BACKEND_URL` | FastAPI URL used by Next.js `/api/*` rewrites | `http://127.0.0.1:8000` |

## API Endpoints

- `GET /api/health` — Health check
- `GET /api/session` — Returns masked BYOK status and Tavily quota status
- `POST /api/session/keys` — Encrypts and saves user BYOK credentials into an `HttpOnly` cookie
- `DELETE /api/session/keys` — Clears the user's BYOK cookie
- `POST /api/research/stream` — Runs the 4-stage pipeline and streams SSE progress events
- `POST /api/research` — Non-streaming JSON research endpoint

## Local Development

1. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Set `SESSION_SECRET`, `TAVILY_API_KEY`, and `TAVILY_FREE_LIMIT`.

2. **Install & start the FastAPI backend**:
   ```bash
   pip install -r backend/requirements.txt
   uvicorn backend.app.main:app --reload --port 8000
   ```

3. **Install & start the Next.js frontend**:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Open `http://localhost:3000`.

## Running Tests & Build Verification

```bash
# Backend tests (BYOK isolation, Tavily quota limit, SSRF guard)
pytest backend/tests/test_api.py -v

# Frontend production build & type check
cd frontend && npm run build
```

## Deployment

### Docker Compose (Recommended)
```bash
cp .env.example .env
# Set ENVIRONMENT=production, SESSION_SECRET, TAVILY_API_KEY, and COOKIE_SECURE=true (if HTTPS)
docker compose up --build -d
```

### Split Hosting (e.g., Vercel + Render / Railway / Fly.io)
- **Backend**: Deploy using [backend/Dockerfile](backend/Dockerfile) or `uvicorn backend.app.main:app --host 0.0.0.0 --port $PORT`. Set `ENVIRONMENT=production`, `SESSION_SECRET`, `TAVILY_API_KEY`, `TAVILY_FREE_LIMIT`, and `COOKIE_SECURE=true`.
- **Frontend**: Deploy `frontend/` on Vercel with `BACKEND_URL=https://your-backend-domain.com`. Next.js `rewrites` proxy `/api/*` to the backend so `HttpOnly` cookies remain same-origin.
