-- MmannXdream Control Center schema (v1).
-- Secrets are never stored in clear: refresh tokens, pairing codes and agent
-- tokens are stored as SHA-256 hashes only.

CREATE TABLE users (
  id          TEXT PRIMARY KEY,
  role        TEXT NOT NULL CHECK (role IN ('owner', 'viewer')),
  name        TEXT NOT NULL,
  created_at  TEXT NOT NULL
);

CREATE TABLE sessions (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id),
  role            TEXT NOT NULL CHECK (role IN ('owner', 'viewer')),
  device_name     TEXT NOT NULL,
  platform        TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  last_used_at    TEXT NOT NULL,
  revoked_at      TEXT,
  revoked_reason  TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE refresh_tokens (
  token_hash  TEXT PRIMARY KEY,           -- SHA-256 hex of the refresh token
  session_id  TEXT NOT NULL REFERENCES sessions(id),
  created_at  TEXT NOT NULL,
  used_at     TEXT                        -- set when rotated; a second use = theft
);
CREATE INDEX idx_refresh_session ON refresh_tokens(session_id);

CREATE TABLE pairing_codes (
  code_hash        TEXT PRIMARY KEY,      -- SHA-256 hex of the normalised code
  role             TEXT NOT NULL CHECK (role IN ('owner', 'viewer')),
  label            TEXT,
  created_at       TEXT NOT NULL,
  expires_at       TEXT NOT NULL,
  used_at          TEXT,
  used_by_session  TEXT
);

CREATE TABLE agents (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  team          TEXT NOT NULL CHECK (team IN ('studio', 'tech', 'core')),
  role          TEXT NOT NULL,
  enabled       INTEGER NOT NULL DEFAULT 1,
  last_seen_at  TEXT,
  updated_at    TEXT
);

CREATE TABLE agent_tokens (
  token_hash    TEXT PRIMARY KEY,         -- SHA-256 hex of the mxa_ token
  id            TEXT NOT NULL UNIQUE,
  agent_id      TEXT NOT NULL REFERENCES agents(id),
  created_at    TEXT NOT NULL,
  revoked_at    TEXT,
  last_used_at  TEXT
);
CREATE INDEX idx_agent_tokens_agent ON agent_tokens(agent_id);

-- Append-only activity log. seq is the sync cursor.
CREATE TABLE events (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  id         TEXT NOT NULL UNIQUE,
  ts         TEXT NOT NULL,
  actor      TEXT NOT NULL,
  kind       TEXT NOT NULL,
  severity   TEXT NOT NULL CHECK (severity IN ('urgent', 'update', 'report')),
  title      TEXT NOT NULL,
  body       TEXT,
  team       TEXT,
  ref_type   TEXT,
  ref_id     TEXT,
  data       TEXT,                        -- JSON
  client_id  TEXT                         -- optional idempotency key from agents
);
CREATE INDEX idx_events_kind ON events(kind, seq);
CREATE INDEX idx_events_severity ON events(severity, seq);
CREATE INDEX idx_events_team ON events(team, seq);
CREATE UNIQUE INDEX idx_events_client ON events(actor, client_id) WHERE client_id IS NOT NULL;

CREATE TRIGGER events_no_update BEFORE UPDATE ON events
BEGIN
  SELECT RAISE(ABORT, 'events are append-only');
END;

CREATE TRIGGER events_no_delete BEFORE DELETE ON events
BEGIN
  SELECT RAISE(ABORT, 'events are append-only');
END;

CREATE TABLE approvals (
  id               TEXT PRIMARY KEY,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  updated_seq      INTEGER,               -- seq of the latest event about this approval
  requested_by     TEXT NOT NULL REFERENCES agents(id),
  title            TEXT NOT NULL,
  action           TEXT NOT NULL,
  why              TEXT NOT NULL,
  expected_result  TEXT NOT NULL,
  risks            TEXT NOT NULL,
  risk             TEXT NOT NULL CHECK (risk IN ('low', 'medium', 'high')),
  reversible       INTEGER NOT NULL,
  rollback         TEXT,
  payload          TEXT,                  -- JSON
  status           TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'revision_requested', 'cancelled', 'executed', 'failed', 'expired')),
  decision         TEXT,                  -- JSON
  execution        TEXT,                  -- JSON
  expires_at       TEXT,
  client_id        TEXT
);
CREATE INDEX idx_approvals_status ON approvals(status, expires_at);
CREATE INDEX idx_approvals_seq ON approvals(updated_seq);
CREATE INDEX idx_approvals_agent ON approvals(requested_by, created_at);
CREATE UNIQUE INDEX idx_approvals_client ON approvals(requested_by, client_id) WHERE client_id IS NOT NULL;

-- Idempotency keys for approval decisions.
CREATE TABLE decision_requests (
  client_id    TEXT PRIMARY KEY,
  approval_id  TEXT NOT NULL REFERENCES approvals(id),
  decision     TEXT NOT NULL,
  created_at   TEXT NOT NULL
);

CREATE TABLE messages (
  id                 TEXT PRIMARY KEY,
  seq                INTEGER,             -- seq of the "message" event
  ts                 TEXT NOT NULL,
  from_actor         TEXT NOT NULL,
  text               TEXT NOT NULL,
  client_id          TEXT,
  team               TEXT,
  read_by_agents_at  TEXT
);
CREATE UNIQUE INDEX idx_messages_client ON messages(from_actor, client_id) WHERE client_id IS NOT NULL;
CREATE INDEX idx_messages_ts ON messages(ts);
CREATE INDEX idx_messages_seq ON messages(seq);

CREATE TABLE push_tokens (
  expo_push_token  TEXT PRIMARY KEY,
  session_id       TEXT NOT NULL REFERENCES sessions(id),
  platform         TEXT NOT NULL,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);
CREATE INDEX idx_push_tokens_session ON push_tokens(session_id);

CREATE TABLE control (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  paused      INTEGER NOT NULL DEFAULT 0,
  paused_at   TEXT,
  paused_by   TEXT,
  reason      TEXT,
  updated_at  TEXT
);
INSERT INTO control (id, paused) VALUES (1, 0);

-- Fixed-window rate-limit counters.
CREATE TABLE rate_limits (
  key           TEXT PRIMARY KEY,
  window_start  INTEGER NOT NULL,         -- unix seconds
  count         INTEGER NOT NULL
);
