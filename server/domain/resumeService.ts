import crypto from 'node:crypto';
import type {
  BuilderProfileDTO,
  ProfileSourceDTO,
  ProofPointDTO,
  ReadinessAuditDTO,
  ReadinessCheckItemDTO,
  ReadinessGapDTO,
  ResumeAuditDTO,
  ResumeSummaryDTO,
} from '../../shared/types.js';
import type { AppConfig } from '../config.js';
import type { ContextDevClient } from '../context/client.js';
import type { SidequestDatabase } from '../db/database.js';
import { AppError, LowCreditsError } from '../security/middleware.js';

export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MiB decoded cap
const UPLOAD_RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const UPLOAD_RATE_MAX = 10;

const KNOWN_SKILLS = [
  'TypeScript',
  'JavaScript',
  'Python',
  'Rust',
  'Go',
  'C++',
  'Java',
  'Swift',
  'Kotlin',
  'React',
  'Next.js',
  'Node.js',
  'Express',
  'FastAPI',
  'PyTorch',
  'TensorFlow',
  'SQLite',
  'PostgreSQL',
  'Redis',
  'Docker',
  'Kubernetes',
  'WebAssembly',
  'GraphQL',
  'Tailwind',
  'AWS',
  'Cloudflare',
  'AI Agents',
  'LLMs',
  'Distributed Systems',
  'Machine Learning',
  'Systems Programming',
  'Open Source',
];

const METRIC_RE =
  /(?:\b\d[\d,.]*\s*(?:%|k\+?|m\+?|ms|x|users?|developers?|stars?|downloads?|requests?|rps|qps|customers?|downloads?)\b|\$\d[\d,.]*[kmb]?|\b(?:top\s+\d+%?|1st|2nd|3rd|winner|finalist)\b)/i;

const EDUCATION_OR_AFFILIATION_RE =
  /(?:\b(?:b\.?s\.?|b\.?a\.?|m\.?s\.?|ph\.?d\.?|m\.?eng\.?|computer science|university|institute of technology|college|fellow|founder|maintainer|engineer|researcher)\b)/i;

const AWARD_RE =
  /(?:\b(?:winner|finalist|grant|fellowship|fellow|award|prize|hackathon|scholarship|nsf|acm|ieee|best\s+\w+)\b)/i;

const GITHUB_URL_RE = /(?:https?:\/\/)?(?:www\.)?github\.com\/[a-z0-9_.-]+/i;
const LIVE_URL_RE =
  /https?:\/\/(?!(?:www\.)?(?:linkedin\.com|x\.com|twitter\.com))[a-z0-9-]+(?:\.[a-z0-9-]+)+/i;

export function sanitizeResumeFileName(raw: string, ext: 'pdf' | 'docx'): string {
  const base = raw
    .replace(/\\/g, '/')
    .split('/')
    .pop() || `resume.${ext}`;
  const stripped = base
    .replace(/[\u0000-\u001F\u007F<>:"|?*]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (!stripped) return `resume.${ext}`;
  if (!stripped.toLowerCase().endsWith(`.${ext}`)) {
    const withoutExt = stripped.replace(/\.[^.]+$/, '');
    return `${(withoutExt || 'resume').slice(0, 74)}.${ext}`;
  }
  return stripped;
}

export function validateResumeBuffer(params: {
  fileName: string;
  contentBase64: string;
  extension?: 'pdf' | 'docx';
}): { buffer: Buffer; extension: 'pdf' | 'docx'; fileName: string } {
  const rawBase64 = params.contentBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!rawBase64 || !/^[A-Za-z0-9+/]*={0,2}$/.test(rawBase64)) {
    throw new AppError(400, 'INVALID_FILE', 'Resume content must be valid base64.');
  }

  // Estimate decoded size before allocating buffer
  const estimatedBytes = Math.floor((rawBase64.length * 3) / 4);
  if (estimatedBytes > MAX_RESUME_BYTES + 4) {
    throw new AppError(
      413,
      'PAYLOAD_TOO_LARGE',
      'Resume file exceeds the 5 MiB size limit.'
    );
  }

  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0) {
    throw new AppError(400, 'INVALID_FILE', 'Resume file is empty.');
  }
  if (buffer.length > MAX_RESUME_BYTES) {
    throw new AppError(
      413,
      'PAYLOAD_TOO_LARGE',
      'Resume file exceeds the 5 MiB size limit.'
    );
  }

  const isPdfMagic =
    buffer.length >= 5 &&
    buffer[0] === 0x25 && // %
    buffer[1] === 0x50 && // P
    buffer[2] === 0x44 && // D
    buffer[3] === 0x46 && // F
    buffer[4] === 0x2d;   // -

  const isZipMagic =
    buffer.length >= 4 &&
    buffer[0] === 0x50 && // P
    buffer[1] === 0x4b && // K
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;

  const lowerName = params.fileName.trim().toLowerCase();
  const declaredExt: 'pdf' | 'docx' | null =
    params.extension ??
    (lowerName.endsWith('.pdf') ? 'pdf' : lowerName.endsWith('.docx') ? 'docx' : null);

  if (isPdfMagic) {
    if (declaredExt && declaredExt !== 'pdf') {
      throw new AppError(
        400,
        'INVALID_FILE_TYPE',
        'File contents are PDF, but the file extension does not match.'
      );
    }
    return {
      buffer,
      extension: 'pdf',
      fileName: sanitizeResumeFileName(params.fileName, 'pdf'),
    };
  }

  if (isZipMagic && declaredExt === 'docx') {
    return {
      buffer,
      extension: 'docx',
      fileName: sanitizeResumeFileName(params.fileName, 'docx'),
    };
  }

  throw new AppError(
    400,
    'INVALID_FILE_TYPE',
    'Only valid PDF (%PDF-) or DOCX (.docx) resume files are supported.'
  );
}

function makeProofPointId(seed: string): string {
  return `pp_${crypto.createHash('sha256').update(seed, 'utf8').digest('hex').slice(0, 10)}`;
}

export function extractSkillsFromText(text: string): string[] {
  const found: string[] = [];
  const lower = text.toLowerCase();
  for (const skill of KNOWN_SKILLS) {
    const escaped = skill.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|[^a-z0-9+#.])${escaped}(?:$|[^a-z0-9+#.])`, 'i');
    if (re.test(lower)) {
      found.push(skill);
    }
  }
  return found.slice(0, 16);
}

export function analyzeResumeMarkdown(params: {
  markdown: string;
  fileName: string;
  extension: 'pdf' | 'docx';
  profile: BuilderProfileDTO | null;
  parseCreditsUsed: number;
  uploadedAt?: string;
}): ResumeAuditDTO {
  const text = params.markdown || '';
  const words = text.trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const extractedSkills = extractSkillsFromText(text);

  // Extract background line (degree, university, or primary builder headline)
  let backgroundLine: string | null = null;
  for (const line of lines.slice(0, 15)) {
    const clean = line.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim();
    if (clean.length >= 10 && clean.length <= 160 && EDUCATION_OR_AFFILIATION_RE.test(clean)) {
      backgroundLine = clean;
      break;
    }
  }

  // Extract bullet / highlight lines
  const bulletLines = lines
    .filter((l) => /^[-*•]\s+/.test(l))
    .map((l) => l.replace(/^[-*•]\s+/, '').replace(/\*\*/g, '').trim())
    .filter((l) => l.length >= 18 && l.length <= 320);

  const extractedHighlights = bulletLines.slice(0, 8);

  // Build up to 12 copyable Proof Points from resume markdown
  const proofPoints: ProofPointDTO[] = [];
  const seenDetail = new Set<string>();
  const addPoint = (
    category: ProofPointDTO['category'],
    headline: string,
    detail: string,
    evidenceSource: ProofPointDTO['evidenceSource'] = 'resume'
  ): void => {
    const key = detail.toLowerCase().slice(0, 80);
    if (seenDetail.has(key) || proofPoints.length >= 12) return;
    seenDetail.add(key);
    proofPoints.push({
      id: makeProofPointId(`${category}:${key}`),
      category,
      headline: headline.slice(0, 90),
      detail: detail.slice(0, 260),
      evidenceSource,
    });
  };

  for (const bullet of bulletLines) {
    const dashSplit = bullet.split(/\s+[—–-]\s+/);
    const headline = dashSplit[0]?.trim() || bullet.slice(0, 60);
    if (METRIC_RE.test(bullet)) {
      addPoint('metric', headline, bullet, 'resume');
    } else if (AWARD_RE.test(bullet)) {
      addPoint('award', headline, bullet, 'resume');
    } else {
      addPoint('project', headline, bullet, 'resume');
    }
  }

  if (backgroundLine) {
    addPoint('education', 'Background & Eligibility', backgroundLine, 'resume');
  }

  if (extractedSkills.length > 0) {
    addPoint(
      'stack',
      `Core Stack (${extractedSkills.length} technologies)`,
      `Verified technical depth in ${extractedSkills.slice(0, 8).join(', ')}.`,
      'resume'
    );
  }

  // Merge proof points from existing profile sources too
  const profilePoints = buildProfileProofPoints(params.profile);
  for (const pp of profilePoints) {
    addPoint(pp.category, pp.headline, pp.detail, pp.evidenceSource);
  }

  // Compute 6-item deterministic Readiness Score (weights sum to 100)
  const readinessChecks = computeReadinessChecks({
    profile: params.profile,
    resumeText: text,
    extractedSkills,
    bulletCount: bulletLines.length,
    backgroundLine,
    hasMetrics: proofPoints.some((p) => p.category === 'metric'),
  });
  const readinessScore = readinessChecks.reduce(
    (sum, c) => sum + (c.passed ? c.impactWeight : 0),
    0
  );

  return {
    fileName: params.fileName,
    extension: params.extension,
    uploadedAt: params.uploadedAt ?? new Date().toISOString(),
    wordCount,
    readinessScore,
    extractedSkills,
    extractedHighlights,
    backgroundLine,
    proofPoints,
    readinessChecks,
    parseCreditsUsed: params.parseCreditsUsed,
  };
}

function buildProfileProofPoints(profile: BuilderProfileDTO | null): ProofPointDTO[] {
  if (!profile) return [];
  const points: ProofPointDTO[] = [];

  for (const st of profile.startups.slice(0, 3)) {
    const srcKind = st.sourceUrl
      ? inferEvidenceSource(st.sourceUrl)
      : 'portfolio';
    points.push({
      id: makeProofPointId(`startup:${st.name}`),
      category: 'project',
      headline: `${st.name} (${st.role})`,
      detail: `${st.oneLiner}${st.url ? ` (${st.url})` : ''}`,
      evidenceSource: srcKind,
    });
  }

  for (const proj of profile.projects.slice(0, 3)) {
    points.push({
      id: makeProofPointId(`project:${proj}`),
      category: 'project',
      headline: proj,
      detail: `Public software project ${proj} demonstrating shipped implementation.`,
      evidenceSource: 'github',
    });
  }

  if (profile.skills.length >= 3) {
    points.push({
      id: makeProofPointId(`stack:${profile.skills.slice(0, 5).join(',')}`),
      category: 'stack',
      headline: `Primary Stack: ${profile.skills.slice(0, 4).join(', ')}`,
      detail: `Demonstrated public stack across ${profile.skills.slice(0, 8).join(', ')}.`,
      evidenceSource: profile.sources[0]?.kind === 'x' ? 'x' : 'github',
    });
  }

  return points;
}

function inferEvidenceSource(url: string): ProofPointDTO['evidenceSource'] {
  const lower = url.toLowerCase();
  if (lower.includes('github.com')) return 'github';
  if (lower.includes('linkedin.com')) return 'linkedin';
  if (lower.includes('x.com') || lower.includes('twitter.com')) return 'x';
  return 'portfolio';
}

function computeReadinessChecks(params: {
  profile: BuilderProfileDTO | null;
  resumeText?: string;
  extractedSkills: string[];
  bulletCount: number;
  backgroundLine: string | null;
  hasMetrics: boolean;
}): ReadinessCheckItemDTO[] {
  const sources = params.profile?.sources ?? [];
  const combinedText = `${params.resumeText ?? ''}\n${params.profile?.bio ?? ''}\n${sources.map((s) => `${s.url} ${s.summary}`).join('\n')}`;

  const hasGithub =
    sources.some((s) => s.kind === 'github') ||
    GITHUB_URL_RE.test(combinedText) ||
    (params.profile?.projects.length ?? 0) > 0;

  const hasLiveDemos =
    sources.some((s) => s.kind === 'portfolio' || s.kind === 'startup') ||
    (params.profile?.startups.some((s) => Boolean(s.url)) ?? false) ||
    LIVE_URL_RE.test(params.resumeText ?? '');

  const hasMetrics = params.hasMetrics || METRIC_RE.test(combinedText);

  const uniqueSkills = new Set([
    ...(params.profile?.skills ?? []).map((s) => s.toLowerCase()),
    ...params.extractedSkills.map((s) => s.toLowerCase()),
  ]);
  const hasStackClarity = uniqueSkills.size >= 4;

  const hasProjectDepth =
    params.bulletCount >= 2 ||
    (params.profile?.projects.length ?? 0) >= 2 ||
    (params.profile?.startups.length ?? 0) >= 1;

  const hasBackgroundSignals =
    Boolean(params.backgroundLine) ||
    Boolean(params.profile?.stage) ||
    sources.some((s) => s.kind === 'linkedin') ||
    EDUCATION_OR_AFFILIATION_RE.test(combinedText);

  return [
    {
      id: 'public_code',
      label: 'Public code / GitHub linked',
      passed: hasGithub,
      hint: hasGithub
        ? 'Reviewers can verify active repositories directly.'
        : 'Link a GitHub profile or public repo so reviewers can verify shipped code.',
      impactWeight: 20,
    },
    {
      id: 'live_demos',
      label: 'Live shipped demos or URLs',
      passed: hasLiveDemos,
      hint: hasLiveDemos
        ? 'Live project or product URLs give reviewers instant proof of execution.'
        : 'Add a live demo, portfolio, or product URL to stand out from slide-only proposals.',
      impactWeight: 20,
    },
    {
      id: 'quantified_metrics',
      label: 'Quantified impact metrics',
      passed: hasMetrics,
      hint: hasMetrics
        ? 'Concrete numbers (users, latency, stars, or revenue) strengthen grant & fellowship scoring.'
        : 'Add concrete numbers (users, stars, latency improvements, or downloads) or upload a resume (1 cr).',
      impactWeight: 20,
    },
    {
      id: 'stack_clarity',
      label: 'Technical stack clarity',
      passed: hasStackClarity,
      hint: hasStackClarity
        ? `${uniqueSkills.size} technical skills detected for opportunity matching.`
        : 'List at least 4 core languages, frameworks, or infrastructure tools.',
      impactWeight: 15,
    },
    {
      id: 'project_depth',
      label: 'Project depth & narrative',
      passed: hasProjectDepth,
      hint: hasProjectDepth
        ? 'Multiple shipped projects or venture highlights are ready to cite in applications.'
        : 'Highlight at least 2 shipped projects with clear problem-to-solution outcomes.',
      impactWeight: 15,
    },
    {
      id: 'background_signals',
      label: 'Eligibility & background signals',
      passed: hasBackgroundSignals,
      hint: hasBackgroundSignals
        ? 'Clear stage/background context unlocks targeted fellowships, perks, and travel grants.'
        : 'Include your current stage, role, affiliation, or LinkedIn so eligibility checks pass faster.',
      impactWeight: 10,
    },
  ];
}

/**
 * Deterministic 0-credit Readiness Audit & Proof-Point Bank computed for EVERY workspace
 * (works automatically on normal link scans even without a resume, and enriches when a resume exists).
 */
export function buildReadinessAudit(
  profile: BuilderProfileDTO | null,
  resumeAudit: ResumeAuditDTO | null
): ReadinessAuditDTO {
  if (resumeAudit) {
    const profilePoints = buildProfileProofPoints(profile);
    const mergedPoints: ProofPointDTO[] = [...resumeAudit.proofPoints];
    const seen = new Set(mergedPoints.map((p) => p.detail.toLowerCase().slice(0, 80)));
    for (const pp of profilePoints) {
      const key = pp.detail.toLowerCase().slice(0, 80);
      if (!seen.has(key) && mergedPoints.length < 12) {
        seen.add(key);
        mergedPoints.push(pp);
      }
    }
    const checks = resumeAudit.readinessChecks;
    const gaps: ReadinessGapDTO[] = checks
      .filter((c) => !c.passed)
      .map((c) => ({
        id: c.id,
        label: c.label,
        hint: c.hint,
        impactWeight: c.impactWeight,
      }));
    return {
      readinessScore: resumeAudit.readinessScore,
      checks,
      gaps,
      proofPoints: mergedPoints,
      hasResume: true,
      computedAt: resumeAudit.uploadedAt,
    };
  }

  const proofPoints = buildProfileProofPoints(profile);
  const checks = computeReadinessChecks({
    profile,
    extractedSkills: profile?.skills ?? [],
    bulletCount: (profile?.projects.length ?? 0) + (profile?.startups.length ?? 0),
    backgroundLine: null,
    hasMetrics: false,
  });
  const readinessScore = checks.reduce((sum, c) => sum + (c.passed ? c.impactWeight : 0), 0);
  const gaps: ReadinessGapDTO[] = checks
    .filter((c) => !c.passed)
    .map((c) => ({
      id: c.id,
      label: c.label,
      hint: c.hint,
      impactWeight: c.impactWeight,
    }));

  return {
    readinessScore,
    checks,
    gaps,
    proofPoints,
    hasResume: false,
    computedAt: profile?.scannedAt ?? new Date().toISOString(),
  };
}

export function toResumeSummary(audit: ResumeAuditDTO | null): ResumeSummaryDTO | null {
  if (!audit) return null;
  return {
    fileName: audit.fileName,
    extension: audit.extension,
    uploadedAt: audit.uploadedAt,
    wordCount: audit.wordCount,
    backgroundLine: audit.backgroundLine,
    extractedSkills: audit.extractedSkills,
    extractedHighlights: audit.extractedHighlights,
    parseCreditsUsed: audit.parseCreditsUsed,
  };
}

export class ResumeService {
  private readonly uploadTimestamps = new Map<string, number[]>();

  constructor(
    private readonly config: AppConfig,
    private readonly database: SidequestDatabase,
    private readonly contextClient: ContextDevClient
  ) {}

  private checkRateLimit(uid: string, nowMs: number = Date.now()): void {
    const windowStart = nowMs - UPLOAD_RATE_WINDOW_MS;
    const recent = (this.uploadTimestamps.get(uid) ?? []).filter((t) => t > windowStart);
    if (recent.length >= UPLOAD_RATE_MAX) {
      throw new AppError(
        429,
        'RATE_LIMITED',
        'Too many resume uploads. Please wait a few minutes and try again.'
      );
    }
    recent.push(nowMs);
    this.uploadTimestamps.set(uid, recent);
  }

  async uploadAndAuditResume(
    uid: string,
    input: { fileName: string; contentBase64: string; extension?: 'pdf' | 'docx' },
    existingProfile: BuilderProfileDTO | null
  ): Promise<{
    resumeAudit: ResumeAuditDTO;
    resumeSummary: ResumeSummaryDTO;
    readinessAudit: ReadinessAuditDTO;
    updatedProfile: BuilderProfileDTO;
  }> {
    this.checkRateLimit(uid);

    // 1. Validate magic bytes & decoded size <= 5 MiB BEFORE spending 1 credit
    const validated = validateResumeBuffer(input);

    // 2. Check credit balance >= 1 before calling POST /v1/parse
    const usage = await this.contextClient.getUsage(uid, { forceRefresh: true });
    if (usage.creditsRemaining < 1) {
      throw new LowCreditsError(usage.creditsRemaining, 1);
    }

    // 3. Parse in memory (1 cr live, 0 cr demo) — NEVER persist or log raw bytes or raw markdown!
    const parsed = await this.contextClient.parseFile(uid, {
      buffer: validated.buffer,
      extension: validated.extension,
      filename: validated.fileName,
    });

    const parseCreditsUsed = this.config.demoMode ? 0 : Math.max(1, parsed.creditsUsed);
    const nowMs = Date.now();
    const uploadedAt = new Date(nowMs).toISOString();

    // 4. Deterministic 0-extra-credit Readiness Audit & Proof-Point extraction
    const resumeAudit = analyzeResumeMarkdown({
      markdown: parsed.markdown,
      fileName: validated.fileName,
      extension: validated.extension,
      profile: existingProfile,
      parseCreditsUsed,
      uploadedAt,
    });

    // 5. Persist compact audit in resume_audits (no raw bytes or full raw markdown stored)
    this.database.upsertResumeAudit(uid, resumeAudit, nowMs);

    // 6. Merge extracted signals into accounts.profile_json + add/update 'resume' source node
    const resumeSource: ProfileSourceDTO = {
      url: `resume://${validated.fileName}`,
      kind: 'resume',
      handle: validated.fileName,
      title: validated.fileName,
      summary: (
        resumeAudit.backgroundLine ||
        resumeAudit.extractedHighlights[0] ||
        `Parsed resume (${resumeAudit.wordCount} words, ${resumeAudit.proofPoints.length} proof points)`
      ).slice(0, 500),
      signalCount: resumeAudit.extractedSkills.length + resumeAudit.proofPoints.length,
      scrapedAt: uploadedAt,
      status: 'ok',
    };

    const prevSources = (existingProfile?.sources ?? []).filter((s) => s.kind !== 'resume');
    const mergedSkills = mergeUniqueStrings(
      existingProfile?.skills ?? [],
      resumeAudit.extractedSkills,
      20
    );
    const mergedProjects = mergeUniqueStrings(
      existingProfile?.projects ?? [],
      resumeAudit.proofPoints
        .filter((p) => p.category === 'project' || p.category === 'metric')
        .map((p) => p.headline.split('(')[0].trim())
        .filter((h) => h.length >= 2 && h.length <= 80),
      14
    );

    const hasStudentOrResearchSignal =
      Boolean(
        resumeAudit.backgroundLine &&
          /\b(student|b\.?s\.?|m\.?s\.?|ph\.?d\.?|university|undergraduate|research|fellow)\b/i.test(
            resumeAudit.backgroundLine
          )
      );

    const updatedProfile: BuilderProfileDTO = {
      profileUrl: existingProfile?.profileUrl || resumeSource.url,
      sources: [...prevSources, resumeSource],
      startups: existingProfile?.startups ?? [],
      handle: existingProfile?.handle || 'builder',
      bio: existingProfile?.bio || resumeSource.summary,
      skills: mergedSkills,
      domains: existingProfile?.domains?.length
        ? existingProfile.domains
        : ['Developer Tools', 'Open Source', 'Applied AI'],
      projects: mergedProjects,
      stage:
        existingProfile?.stage ??
        (hasStudentOrResearchSignal ? 'student_researcher' : 'solo_indie'),
      scannedAt: uploadedAt,
    };

    this.database.db
      .prepare('UPDATE accounts SET profile_json = ?, updated_at = ? WHERE uid = ?')
      .run(JSON.stringify(updatedProfile), nowMs, uid);

    // 7. Deduct 1 credit in demo mode too? Spec says parseCreditsUsed: 1 live, 0 demo!
    // Invalidate usage cache so UI reflects exact balance
    this.contextClient.invalidateUsage(uid);

    // 8. Record zero-PII telemetry event
    this.database.recordTelemetryEvent('resume_parsed', parseCreditsUsed, nowMs);

    const readinessAudit = buildReadinessAudit(updatedProfile, resumeAudit);
    const resumeSummary = toResumeSummary(resumeAudit)!;

    return {
      resumeAudit,
      resumeSummary,
      readinessAudit,
      updatedProfile,
    };
  }
}

function mergeUniqueStrings(base: string[], incoming: string[], limit: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of [...base, ...incoming]) {
    const cleaned = item.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= limit) break;
  }
  return out;
}
