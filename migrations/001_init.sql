-- WO24 migration 001 — shared leaderboard + booking handoff events + paste publications.
-- Adapter: libSQL (@libsql/client). Local dev: file:./wo24-local.db. Production: Turso
-- (libSQL) URL + auth token via env. NEVER serverless local files in production.
-- No customer data in any table: events carry opaque IDs only; versions carry
-- allowlisted reusable template content only.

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
  id TEXT PRIMARY KEY,               -- 'v' + sha256(canonical content)[0:32]
  script_id TEXT NOT NULL REFERENCES scripts(id),
  campaign_key TEXT NOT NULL REFERENCES campaigns(key),
  content_hash TEXT NOT NULL,
  content TEXT NOT NULL,             -- JSON: allowlisted reusable template only
  pii_flag INTEGER NOT NULL DEFAULT 0,  -- 1 = possible personal info; publication blocked pending review
  created_at INTEGER NOT NULL,
  UNIQUE (campaign_key, content_hash)
);
-- script_versions rows are IMMUTABLE: no UPDATE path exists in the API.

CREATE TABLE IF NOT EXISTS handoff_events (
  event_id TEXT PRIMARY KEY,         -- opaque client-generated ID (no customer data)
  lead_session_id TEXT NOT NULL,     -- opaque per-lead session ID (new-lead flow)
  campaign_key TEXT NOT NULL REFERENCES campaigns(key),
  version_id TEXT NOT NULL REFERENCES script_versions(id),
  agent_id TEXT NOT NULL,            -- server-verified token identity, NOT typed Setter Name
  status TEXT NOT NULL CHECK (status IN ('recorded')),
  created_at INTEGER NOT NULL,
  UNIQUE (lead_session_id, campaign_key)   -- one credit per lead session per campaign
);

CREATE TABLE IF NOT EXISTS paste_publications (
  version_id TEXT PRIMARY KEY REFERENCES script_versions(id),
  status TEXT NOT NULL CHECK (status IN ('pending','publishing','published','failed','ambiguous','review-required','unconfigured')),
  visibility TEXT NOT NULL DEFAULT 'private',
  paste_key TEXT,
  paste_url TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_version ON handoff_events(version_id);
CREATE INDEX IF NOT EXISTS idx_versions_campaign ON script_versions(campaign_key);