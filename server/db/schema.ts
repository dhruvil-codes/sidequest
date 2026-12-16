export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS accounts (
  uid TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_email TEXT NOT NULL DEFAULT '',
  user_name TEXT NOT NULL DEFAULT '',
  org_name TEXT NOT NULL DEFAULT '',
  access_token_enc TEXT,
  refresh_token_enc TEXT,
  token_expires_at INTEGER NOT NULL DEFAULT 0,
  needs_reconnect INTEGER NOT NULL DEFAULT 0,
  profile_url TEXT,
  profile_json TEXT,
  preferences_json TEXT,
  pending_scan_urls_json TEXT,
  monitors_json TEXT NOT NULL DEFAULT '[]',
  onboarded_at INTEGER,
  last_synced_at INTEGER,
  demo_credits_remaining INTEGER NOT NULL DEFAULT 850,
  demo_credits_limit INTEGER NOT NULL DEFAULT 1000,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  uid TEXT,
  oauth_state TEXT,
  code_verifier TEXT,
  pending_urls_json TEXT,
  pending_expires_at INTEGER,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (uid) REFERENCES accounts(uid) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_sessions_uid ON sessions(uid);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS opportunities (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  canonical_url TEXT NOT NULL,
  official_url TEXT NOT NULL,
  domain TEXT NOT NULL,
  title TEXT NOT NULL,
  organization TEXT NOT NULL,
  category TEXT NOT NULL,
  value_display TEXT NOT NULL,
  value_usd INTEGER NOT NULL DEFAULT 0,
  deadline_iso TEXT,
  is_rolling INTEGER NOT NULL DEFAULT 0,
  match_score INTEGER NOT NULL DEFAULT 80,
  why_it_fits TEXT NOT NULL,
  summary_bullets_json TEXT NOT NULL,
  eligibility_pills_json TEXT NOT NULL,
  eligibility_checks_json TEXT NOT NULL,
  change_summary TEXT,
  change_detected_at INTEGER,
  stream_id TEXT,
  saved INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  applied INTEGER NOT NULL DEFAULT 0,
  application_status TEXT NOT NULL DEFAULT 'drafting',
  verified_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (uid) REFERENCES accounts(uid) ON DELETE CASCADE,
  UNIQUE(uid, canonical_url)
);
CREATE INDEX IF NOT EXISTS idx_opp_uid_state ON opportunities(uid, hidden, saved, applied);
CREATE INDEX IF NOT EXISTS idx_opp_uid_deadline ON opportunities(uid, deadline_iso);

CREATE TABLE IF NOT EXISTS prep_briefs (
  id TEXT PRIMARY KEY,
  opportunity_id TEXT NOT NULL UNIQUE,
  uid TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'ultra',
  upgraded_from_fast INTEGER NOT NULL DEFAULT 0,
  brief_json TEXT NOT NULL,
  credits_spent INTEGER NOT NULL DEFAULT 100,
  generated_at INTEGER NOT NULL,
  FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
  FOREIGN KEY (uid) REFERENCES accounts(uid) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_prep_uid ON prep_briefs(uid);

CREATE TABLE IF NOT EXISTS brand_cache (
  domain TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  logo_url TEXT,
  accent_color TEXT,
  fetched_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_messages (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  role TEXT NOT NULL,
  kind TEXT NOT NULL,
  intent TEXT,
  text TEXT NOT NULL,
  payload_json TEXT,
  credits_spent INTEGER NOT NULL DEFAULT 0,
  suggested_prompts_json TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (uid) REFERENCES accounts(uid) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_ws_msg_uid_time ON workspace_messages(uid, created_at);

CREATE TABLE IF NOT EXISTS resume_audits (
  uid TEXT PRIMARY KEY,
  file_name TEXT NOT NULL,
  extension TEXT NOT NULL,
  word_count INTEGER NOT NULL DEFAULT 0,
  readiness_score INTEGER NOT NULL DEFAULT 0,
  background_line TEXT,
  extracted_skills_json TEXT NOT NULL DEFAULT '[]',
  extracted_highlights_json TEXT NOT NULL DEFAULT '[]',
  proof_points_json TEXT NOT NULL DEFAULT '[]',
  readiness_checks_json TEXT NOT NULL DEFAULT '[]',
  parse_credits_used INTEGER NOT NULL DEFAULT 1,
  uploaded_at INTEGER NOT NULL,
  FOREIGN KEY (uid) REFERENCES accounts(uid) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS telemetry_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  credits_delta INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_telemetry_type_time ON telemetry_events(event_type, created_at);
`;
