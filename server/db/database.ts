import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_SQL } from './schema.js';

export interface AccountRow {
  uid: string;
  organization_id: string;
  user_id: string;
  user_email: string;
  user_name: string;
  org_name: string;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  token_expires_at: number;
  needs_reconnect: number;
  profile_url: string | null;
  profile_json: string | null;
  preferences_json: string | null;
  monitors_json: string;
  onboarded_at: number | null;
  last_synced_at: number | null;
  demo_credits_remaining: number;
  demo_credits_limit: number;
  created_at: number;
  updated_at: number;
}

export interface SessionRow {
  sid: string;
  uid: string | null;
  oauth_state: string | null;
  code_verifier: string | null;
  pending_expires_at: number | null;
  expires_at: number;
  created_at: number;
}

export interface OpportunityRow {
  id: string;
  uid: string;
  canonical_url: string;
  official_url: string;
  domain: string;
  title: string;
  organization: string;
  category: string;
  value_display: string;
  value_usd: number;
  deadline_iso: string | null;
  is_rolling: number;
  match_score: number;
  why_it_fits: string;
  summary_bullets_json: string;
  eligibility_pills_json: string;
  eligibility_checks_json: string;
  change_summary: string | null;
  change_detected_at: number | null;
  stream_id: string | null;
  saved: number;
  hidden: number;
  applied: number;
  application_status: string;
  verified_at: number;
  created_at: number;
  updated_at: number;
}

export interface PrepBriefRow {
  id: string;
  opportunity_id: string;
  uid: string;
  brief_json: string;
  credits_spent: number;
  generated_at: number;
}

export interface BrandCacheRow {
  domain: string;
  name: string;
  logo_url: string | null;
  accent_color: string | null;
  fetched_at: number;
  expires_at: number;
}

export class SidequestDatabase {
  public readonly db: DatabaseSync;

  constructor(databasePath: string) {
    if (databasePath !== ':memory:') {
      const absPath = path.resolve(databasePath);
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      this.db = new DatabaseSync(absPath);
    } else {
      this.db = new DatabaseSync(':memory:');
    }

    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec(SCHEMA_SQL);
  }

  close(): void {
    this.db.close();
  }

  getAccount(uid: string): AccountRow | undefined {
    const stmt = this.db.prepare('SELECT * FROM accounts WHERE uid = ?');
    return stmt.get(uid) as AccountRow | undefined;
  }

  getSession(sid: string): SessionRow | undefined {
    const stmt = this.db.prepare('SELECT * FROM sessions WHERE sid = ?');
    return stmt.get(sid) as SessionRow | undefined;
  }

  purgeExpiredSessions(nowMs: number = Date.now()): void {
    this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowMs);
  }
}
