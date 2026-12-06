-- WO38 ADDITIVE ONLY. Explicitly apply to a verified target; never on HTTP requests.
-- Membership is operator-approved by existing scoreboard nickname, out of band.
-- No public signup/join endpoint. One team per account in v1; no emails/real names.
CREATE TABLE IF NOT EXISTS pitch_members (
 account_id TEXT PRIMARY KEY REFERENCES score_accounts(id),
 team_id TEXT NOT NULL,
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 approved_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pitch_versions (
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES score_accounts(id),
 team_id TEXT NOT NULL,
 content TEXT NOT NULL,
 sections TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pitch_heads (
 owner_id TEXT PRIMARY KEY REFERENCES score_accounts(id),
 team_id TEXT NOT NULL,
 version_id TEXT,
 revision INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pitch_heads_team ON pitch_heads(team_id,version_id);
