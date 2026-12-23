"""SQLite-backed per-user Tavily free-tier quota tracking (zero API keys stored)."""

from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
import sqlite3
from typing import Iterator


class QuotaStore:
    """Tracks how many free Tavily searches a user has consumed."""

    def __init__(self, db_path: str) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path, timeout=10.0, isolation_level=None)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
        finally:
            conn.close()

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA synchronous=NORMAL")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS tavily_usage (
                    session_id TEXT PRIMARY KEY,
                    ip_hash TEXT NOT NULL,
                    used_count INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_tavily_usage_ip_hash
                ON tavily_usage (ip_hash)
                """
            )

    def get_used_count(self, session_id: str, ip_hash: str) -> int:
        """Return the highest usage count across this session or hashed IP."""
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT
                    COALESCE((SELECT used_count FROM tavily_usage WHERE session_id = ?), 0) AS sess_used,
                    COALESCE((SELECT MAX(used_count) FROM tavily_usage WHERE ip_hash = ?), 0) AS ip_used
                """,
                (session_id, ip_hash),
            ).fetchone()
            if not row:
                return 0
            return max(int(row["sess_used"]), int(row["ip_used"]))

    def consume_free_search(self, session_id: str, ip_hash: str, free_limit: int) -> tuple[bool, int]:
        """Atomically check and consume 1 free Tavily search. Returns (allowed, new_used)."""
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                row = conn.execute(
                    """
                    SELECT
                        COALESCE((SELECT used_count FROM tavily_usage WHERE session_id = ?), 0) AS sess_used,
                        COALESCE((SELECT MAX(used_count) FROM tavily_usage WHERE ip_hash = ?), 0) AS ip_used
                    """,
                    (session_id, ip_hash),
                ).fetchone()
                current_used = max(int(row["sess_used"]), int(row["ip_used"])) if row else 0
                if current_used >= free_limit:
                    conn.execute("ROLLBACK")
                    return False, current_used

                new_used = current_used + 1
                conn.execute(
                    """
                    INSERT INTO tavily_usage (session_id, ip_hash, used_count, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(session_id) DO UPDATE SET
                        ip_hash = excluded.ip_hash,
                        used_count = excluded.used_count,
                        updated_at = excluded.updated_at
                    """,
                    (session_id, ip_hash, new_used, now, now),
                )
                conn.execute("COMMIT")
                return True, new_used
            except Exception:
                conn.execute("ROLLBACK")
                raise
