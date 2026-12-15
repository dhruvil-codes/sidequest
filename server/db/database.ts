import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  WorkspaceChatIntent,
  WorkspaceMessageDTO,
  WorkspaceMessageKind,
} from '../../shared/types.js';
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
  pending_scan_urls_json: string | null;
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
  pending_urls_json: string | null;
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

export interface WorkspaceMessageRow {
  id: string;
  uid: string;
  role: string;
  kind: string;
  intent: string | null;
  text: string;
  payload_json: string | null;
  credits_spent: number;
  suggested_prompts_json: string | null;
  created_at: number;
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
    this.runMigrations();
  }

  private runMigrations(): void {
    this.ensureColumn('accounts', 'pending_scan_urls_json', 'TEXT');
    this.ensureColumn('sessions', 'pending_urls_json', 'TEXT');
    this.ensureColumn('workspace_messages', 'intent', 'TEXT');
    this.ensureColumn('workspace_messages', 'suggested_prompts_json', 'TEXT');
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const rows = this.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!rows.some((r) => r.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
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

  getAccountPendingScanUrls(uid: string): string[] {
    const account = this.getAccount(uid);
    return parseStringArrayJson(account?.pending_scan_urls_json ?? null);
  }

  setAccountPendingScanUrls(uid: string, urls: string[] | null): void {
    const encoded = urls && urls.length > 0 ? JSON.stringify(urls) : null;
    this.db
      .prepare('UPDATE accounts SET pending_scan_urls_json = ?, updated_at = ? WHERE uid = ?')
      .run(encoded, Date.now(), uid);
  }

  consumeAccountPendingScanUrls(uid: string): string[] {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const account = this.getAccount(uid);
      const urls = parseStringArrayJson(account?.pending_scan_urls_json ?? null);
      if (urls.length > 0) {
        this.db
          .prepare('UPDATE accounts SET pending_scan_urls_json = NULL, updated_at = ? WHERE uid = ?')
          .run(Date.now(), uid);
      }
      this.db.exec('COMMIT');
      return urls;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  listWorkspaceMessages(uid: string, limit = 100): WorkspaceMessageDTO[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM (
           SELECT *, rowid AS _rid FROM workspace_messages
           WHERE uid = ?
           ORDER BY created_at DESC, rowid DESC
           LIMIT ?
         ) sub
         ORDER BY created_at ASC, _rid ASC`
      )
      .all(uid, limit) as unknown as WorkspaceMessageRow[];

    return rows.map((row) => ({
      id: row.id,
      role: row.role === 'user' ? 'user' : 'assistant',
      kind: row.kind as WorkspaceMessageKind,
      ...(row.intent ? { intent: row.intent as WorkspaceChatIntent } : {}),
      text: row.text,
      ...(row.payload_json ? { payload: safeParseRecord(row.payload_json) } : {}),
      creditsSpent: row.credits_spent,
      ...(row.suggested_prompts_json
        ? { suggestedPrompts: parseStringArrayJson(row.suggested_prompts_json) }
        : {}),
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  appendWorkspaceMessage(
    uid: string,
    input: {
      id?: string;
      role: 'user' | 'assistant';
      kind: WorkspaceMessageKind;
      intent?: WorkspaceChatIntent;
      text: string;
      payload?: Record<string, unknown>;
      creditsSpent?: number;
      suggestedPrompts?: string[];
      createdAtMs?: number;
    }
  ): WorkspaceMessageDTO {
    const id = input.id ?? `msg_${crypto.randomBytes(8).toString('hex')}`;
    const createdAtMs = input.createdAtMs ?? Date.now();
    const creditsSpent = input.creditsSpent ?? 0;

    this.db
      .prepare(
        `INSERT INTO workspace_messages (
           id, uid, role, kind, intent, text, payload_json,
           credits_spent, suggested_prompts_json, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        uid,
        input.role,
        input.kind,
        input.intent ?? null,
        input.text,
        input.payload ? JSON.stringify(input.payload) : null,
        creditsSpent,
        input.suggestedPrompts?.length ? JSON.stringify(input.suggestedPrompts) : null,
        createdAtMs
      );

    return {
      id,
      role: input.role,
      kind: input.kind,
      ...(input.intent ? { intent: input.intent } : {}),
      text: input.text,
      ...(input.payload ? { payload: input.payload } : {}),
      creditsSpent,
      ...(input.suggestedPrompts?.length ? { suggestedPrompts: input.suggestedPrompts } : {}),
      createdAt: new Date(createdAtMs).toISOString(),
    };
  }
}

export function parseStringArrayJson(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  } catch {
    return [];
  }
}

function safeParseRecord(raw: string): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return undefined;
  } catch {
    return undefined;
  }
}
