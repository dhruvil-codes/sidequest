import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AdminMetricsDTO,
  ProofPointDTO,
  ReadinessCheckItemDTO,
  ResumeAuditDTO,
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
  mode: string;
  upgraded_from_fast: number;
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

export interface ResumeAuditRow {
  uid: string;
  file_name: string;
  extension: string;
  word_count: number;
  readiness_score: number;
  background_line: string | null;
  extracted_skills_json: string;
  extracted_highlights_json: string;
  proof_points_json: string;
  readiness_checks_json: string;
  parse_credits_used: number;
  uploaded_at: number;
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
    this.ensureColumn('prep_briefs', 'mode', "TEXT NOT NULL DEFAULT 'ultra'");
    this.ensureColumn('prep_briefs', 'upgraded_from_fast', 'INTEGER NOT NULL DEFAULT 0');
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

  getResumeAudit(uid: string): ResumeAuditDTO | null {
    const row = this.db
      .prepare('SELECT * FROM resume_audits WHERE uid = ?')
      .get(uid) as ResumeAuditRow | undefined;
    if (!row) return null;

    return {
      fileName: row.file_name,
      extension: row.extension === 'docx' ? 'docx' : 'pdf',
      uploadedAt: new Date(row.uploaded_at).toISOString(),
      wordCount: row.word_count,
      readinessScore: row.readiness_score,
      backgroundLine: row.background_line,
      extractedSkills: parseStringArrayJson(row.extracted_skills_json),
      extractedHighlights: parseStringArrayJson(row.extracted_highlights_json),
      proofPoints: safeParseArrayJson<ProofPointDTO>(row.proof_points_json),
      readinessChecks: safeParseArrayJson<ReadinessCheckItemDTO>(row.readiness_checks_json),
      parseCreditsUsed: row.parse_credits_used,
    };
  }

  upsertResumeAudit(
    uid: string,
    audit: ResumeAuditDTO,
    uploadedAtMs: number = Date.now()
  ): void {
    this.db
      .prepare(
        `INSERT INTO resume_audits (
           uid, file_name, extension, word_count, readiness_score, background_line,
           extracted_skills_json, extracted_highlights_json, proof_points_json,
           readiness_checks_json, parse_credits_used, uploaded_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(uid) DO UPDATE SET
           file_name = excluded.file_name,
           extension = excluded.extension,
           word_count = excluded.word_count,
           readiness_score = excluded.readiness_score,
           background_line = excluded.background_line,
           extracted_skills_json = excluded.extracted_skills_json,
           extracted_highlights_json = excluded.extracted_highlights_json,
           proof_points_json = excluded.proof_points_json,
           readiness_checks_json = excluded.readiness_checks_json,
           parse_credits_used = excluded.parse_credits_used,
           uploaded_at = excluded.uploaded_at`
      )
      .run(
        uid,
        audit.fileName,
        audit.extension,
        audit.wordCount,
        audit.readinessScore,
        audit.backgroundLine,
        JSON.stringify(audit.extractedSkills),
        JSON.stringify(audit.extractedHighlights),
        JSON.stringify(audit.proofPoints),
        JSON.stringify(audit.readinessChecks),
        audit.parseCreditsUsed,
        uploadedAtMs
      );
  }

  recordTelemetryEvent(
    eventType: string,
    creditsDelta = 0,
    createdAtMs: number = Date.now()
  ): void {
    this.db
      .prepare(
        'INSERT INTO telemetry_events (event_type, credits_delta, created_at) VALUES (?, ?, ?)'
      )
      .run(eventType, Math.max(0, Math.round(creditsDelta)), createdAtMs);
  }

  getAdminMetrics(nowMs: number = Date.now()): AdminMetricsDTO {
    const sevenDaysAgo = nowMs - 7 * 86_400_000;
    const thirtyDaysAgo = nowMs - 30 * 86_400_000;

    const countQuery = (sql: string, ...params: Array<string | number>): number => {
      const row = this.db.prepare(sql).get(...params) as { c?: number } | undefined;
      return Number(row?.c ?? 0);
    };

    const totalAccounts = countQuery('SELECT COUNT(*) AS c FROM accounts');
    const onboardedAccounts = countQuery(
      'SELECT COUNT(*) AS c FROM accounts WHERE onboarded_at IS NOT NULL'
    );
    const active7d = countQuery(
      'SELECT COUNT(*) AS c FROM accounts WHERE MAX(COALESCE(last_synced_at, 0), updated_at) >= ?',
      sevenDaysAgo
    );
    const active30d = countQuery(
      'SELECT COUNT(*) AS c FROM accounts WHERE MAX(COALESCE(last_synced_at, 0), updated_at) >= ?',
      thirtyDaysAgo
    );

    const totalScans = countQuery(
      "SELECT COUNT(*) AS c FROM telemetry_events WHERE event_type = 'discovery_scan_run'"
    );
    const resumeAuditCount = countQuery('SELECT COUNT(*) AS c FROM resume_audits');
    const resumeEventCount = countQuery(
      "SELECT COUNT(*) AS c FROM telemetry_events WHERE event_type = 'resume_parsed'"
    );
    const resumesParsed = Math.max(resumeAuditCount, resumeEventCount);

    const fastPreps = countQuery("SELECT COUNT(*) AS c FROM prep_briefs WHERE mode = 'fast'");
    const ultraPreps = countQuery("SELECT COUNT(*) AS c FROM prep_briefs WHERE mode = 'ultra'");
    const batchPrepsRun = countQuery(
      "SELECT COUNT(*) AS c FROM telemetry_events WHERE event_type = 'batch_prep_run'"
    );

    const monitorRows = this.db
      .prepare('SELECT monitors_json FROM accounts')
      .all() as Array<{ monitors_json: string }>;
    let activeMonitorsTotal = 0;
    for (const row of monitorRows) {
      try {
        const parsed = JSON.parse(row.monitors_json);
        if (Array.isArray(parsed)) {
          for (const m of parsed) {
            if (m && typeof m === 'object' && (m as { active?: boolean }).active !== false) {
              activeMonitorsTotal += 1;
            }
          }
        }
      } catch {
        // Ignore malformed monitor JSON
      }
    }

    const msgCredits = countQuery(
      'SELECT COALESCE(SUM(credits_spent), 0) AS c FROM workspace_messages'
    );
    const briefCredits = countQuery(
      'SELECT COALESCE(SUM(credits_spent), 0) AS c FROM prep_briefs'
    );
    const resumeCredits = countQuery(
      'SELECT COALESCE(SUM(parse_credits_used), 0) AS c FROM resume_audits'
    );
    const totalCreditsConsumed = msgCredits + briefCredits + resumeCredits;

    const shareCardsExported = countQuery(
      "SELECT COUNT(*) AS c FROM telemetry_events WHERE event_type = 'share_card_exported'"
    );
    const upgradeCtaShown = countQuery(
      "SELECT COUNT(*) AS c FROM telemetry_events WHERE event_type = 'upgrade_cta_shown'"
    );
    const upgradeCtaClicked = countQuery(
      "SELECT COUNT(*) AS c FROM telemetry_events WHERE event_type = 'upgrade_cta_clicked'"
    );

    return {
      generatedAt: new Date(nowMs).toISOString(),
      accounts: {
        total: totalAccounts,
        onboarded: onboardedAccounts,
        active7d,
        active30d,
      },
      usage: {
        totalScans,
        resumesParsed,
        fastPreps,
        ultraPreps,
        batchPrepsRun,
        activeMonitorsTotal,
        totalCreditsConsumed,
      },
      conversionSignals: {
        shareCardsExported,
        upgradeCtaShown,
        upgradeCtaClicked,
      },
    };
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

function safeParseArrayJson<T>(raw: string | null): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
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
