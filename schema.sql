-- WO32 — CallAssist shared-scripts schema for Cloudflare D1 (SQLite).
-- Run ONCE in dash.cloudflare.com → D1 → callassist-db → Console (the Worker also
-- self-ensures these statements on first request). Replaces migrations/001_init.sql:
-- no paste_publications (Pastebin dropped — content lives in script_versions.content),
-- script_versions gains `shared` (publish marks shareable) + `agent_name` (consented
-- display name), handoff_events.version_id is NULLABLE (consent unchecked = opaque
-- credit with no content). No customer data in any table.
-- WO33 adds `sessions` (invite-only sign-in; see below). Statements here are kept
-- identical to worker-api.js SCHEMA_SQL.

CREATE TABLE IF NOT EXISTS campaigns (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS scripts (
  id TEXT PRIMARY KEY,               -- campaign_key + ':' + title-slug
  campaign_key TEXT NOT NULL REFERENCES campaigns(key),
  title TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS script_versions (
  id TEXT PRIMARY KEY,               -- 'v' + sha256(campaign + canonical content)[0:32]
  script_id TEXT NOT NULL REFERENCES scripts(id),
  campaign_key TEXT NOT NULL REFERENCES campaigns(key),
  content_hash TEXT NOT NULL,
  content TEXT NOT NULL,             -- JSON: allowlisted reusable template only (v2 incl mind)
  pii_flag INTEGER NOT NULL DEFAULT 0,  -- 1 = possible personal info; sharing blocked pending review
  shared INTEGER NOT NULL DEFAULT 0,    -- WO32: /api/publish marks the version shareable
  agent_name TEXT,                      -- WO32: consented agent display name (never customer data)
  created_at INTEGER NOT NULL,
  UNIQUE (campaign_key, content_hash)
);
-- script_versions rows are IMMUTABLE: no UPDATE path exists except the shared flag.

CREATE TABLE IF NOT EXISTS handoff_events (
  event_id TEXT PRIMARY KEY,         -- opaque client-generated ID (no customer data)
  lead_session_id TEXT NOT NULL,     -- opaque per-lead session ID (new-lead flow)
  campaign_key TEXT NOT NULL REFERENCES campaigns(key),
  version_id TEXT REFERENCES script_versions(id),  -- NULL = credit recorded with NO content shared
  agent_id TEXT NOT NULL,            -- server-verified token identity, NOT a typed name
  status TEXT NOT NULL CHECK (status IN ('recorded')),
  created_at INTEGER NOT NULL,
  UNIQUE (lead_session_id, campaign_key)   -- one credit per lead session per campaign
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);

-- WO33: one-click recording sessions (open enrollment; optional invite codes map to
-- admin-chosen identities). id = SHA-256 of the opaque cookie session id (the raw id
-- exists only in the HttpOnly cookie); csrf = double-submit token echoed via
-- x-csrf-token on state-changing requests. Identity is derived from agent_id here,
-- never from a client-supplied name. Optional invite codes live ONLY in INVITE_CODES.
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  csrf TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

-- WO34: weekly leaderboard entries. One row per (campaign, identity, week): identity is
-- 'agent:<first-name-slug>' or 'file:<file-name-slug>' (agent's choice at consent). Each
-- credited handoff overwrites the entry (latest version_id + label) and adds +1 handoff.
-- week_start = Friday 00:00 America/Los_Angeles (week runs Friday -> Thursday).
-- script_versions stays immutable underneath; the entry points at its LATEST version.
CREATE TABLE IF NOT EXISTS leaderboard_entries (
  campaign_key TEXT NOT NULL,
  entry_key TEXT NOT NULL,
  week_start INTEGER NOT NULL,
  label TEXT NOT NULL,
  version_id TEXT,
  handoffs INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (campaign_key, entry_key, week_start)
);

CREATE INDEX IF NOT EXISTS idx_events_version ON handoff_events(version_id);
CREATE INDEX IF NOT EXISTS idx_versions_campaign ON script_versions(campaign_key);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_entries_week ON leaderboard_entries(campaign_key, week_start);

-- WO37: CALENDAR-OPENS scoreboard (fresh tables — nothing links to legacy rows; the
-- legacy tables above are RETIRED: kept for review/cleanup, never read or written by
-- the API, and no production data is deleted by this change).
-- score_accounts: opaque internal id + chosen public username (case-insensitive
-- uniqueness via username_key) + SHA-256 verifier of the one-time recovery code.
-- No real names, emails, calendar URLs, campaign/profile names or customer data.
CREATE TABLE IF NOT EXISTS score_accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  username_key TEXT NOT NULL UNIQUE,
  code_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- WO37: persistent revocable sessions. id = SHA-256 of the opaque HttpOnly cookie id;
-- csrf = double-submit token; server-side expiry. Account derived from the row only.
CREATE TABLE IF NOT EXISTS score_sessions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  csrf TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

-- WO37: one row per deliberate calendar launch. event_id PK = atomic idempotency
-- (retries with the same id never increment). week_start = Monday 00:00 Asia/Manila.
CREATE TABLE IF NOT EXISTS score_events (
  event_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  week_start INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_score_events_week ON score_events(week_start, account_id);
CREATE INDEX IF NOT EXISTS idx_score_events_account ON score_events(account_id);
CREATE INDEX IF NOT EXISTS idx_score_sessions_expiry ON score_sessions(expires_at);