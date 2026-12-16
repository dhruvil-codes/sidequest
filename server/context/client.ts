import type {
  BuilderStage,
  MonitorCadence,
  MonitorDTO,
  OpportunityCategory,
  PrepBriefSectionsDTO,
  UsageDTO,
} from '../../shared/types.js';

export interface ScrapeParams {
  url: string;
  markdown?: boolean;
  json?: boolean;
  jsonSchema?: Record<string, unknown>;
  changes?: boolean;
  streamId?: string;
}

export interface ScrapedOpportunityJson {
  title?: string;
  organization?: string;
  category?: OpportunityCategory;
  valueDisplay?: string;
  valueUsd?: number;
  deadlineIso?: string | null;
  isRolling?: boolean;
  status?: string;
  summaryBullets?: string[];
  eligibilityPills?: string[];
  eligibilityAmbiguous?: boolean;
  locationRequirement?: string;
  stageRequirement?: string;
  equityTerms?: string;
  domains?: string[];
  skills?: string[];
  // Profile scrape fields
  handle?: string;
  bio?: string;
  projects?: string[];
  stage?: BuilderStage;
  startups?: Array<{
    name: string;
    role?: string;
    oneLiner?: string;
    url?: string | null;
    domains?: string[];
  }>;
}

export interface ScrapeMetadata {
  title?: string;
  description?: string;
  publishedTime?: string;
  modifiedTime?: string;
  [key: string]: unknown;
}

export interface ScrapeResult {
  url: string;
  markdown: string;
  json: ScrapedOpportunityJson;
  metadata?: ScrapeMetadata;
  changes?: {
    changed: boolean;
    summary: string | null;
  };
}

export interface SearchParams {
  query: string;
  numResults?: number;
  /** Legacy alias for numResults (capped at 10) */
  limit?: number;
  highlights?: boolean;
  freshness?: string;
  includeDomains?: string[];
  excludeDomains?: string[];
}

export interface SearchResultItem {
  url: string;
  title: string;
  snippet: string;
}

export interface AnswersParams {
  /** Primary Context.dev v1 task prompt (max 2000 chars) */
  task?: string;
  /** Legacy alias for task */
  query?: string;
  /** Context.dev v1 controls.sources URLs (max 20) */
  sources?: string[];
  /** Legacy alias for sources */
  urls?: string[];
  mode: 'fast' | 'ultra';
  /** Context.dev v1 example object (NOT JSON Schema) */
  jsonFormatExample?: Record<string, unknown>;
  /** Legacy alias for jsonFormatExample */
  jsonFormat?: Record<string, unknown>;
}

export interface AnswersResult {
  answer: string;
  structured?: PrepBriefSectionsDTO | Record<string, unknown>;
  sources?: string[];
  partial?: boolean;
}

export interface BrandRetrieveResult {
  domain: string;
  name: string;
  logoUrl: string | null;
  accentColor: string;
}

export interface ParseFileParams {
  buffer: Buffer;
  extension: 'pdf' | 'docx';
  filename?: string;
}

export interface ParseFileResult {
  markdown: string;
  creditsUsed: number;
}

export interface CreateMonitorParams {
  label: string;
  target: string;
  kind: 'default' | 'custom';
  type?: 'search' | 'page';
  schedule?: MonitorCadence;
  instructions?: string;
}

export interface ContextDevClient {
  scrape(uid: string, params: ScrapeParams): Promise<ScrapeResult>;
  search(uid: string, params: SearchParams): Promise<SearchResultItem[]>;
  answers(uid: string, params: AnswersParams): Promise<AnswersResult>;
  parseFile(uid: string, params: ParseFileParams): Promise<ParseFileResult>;
  brandRetrieve(uid: string, domain: string): Promise<BrandRetrieveResult | null>;
  listMonitors(uid: string): Promise<MonitorDTO[]>;
  createMonitor(uid: string, params: CreateMonitorParams): Promise<MonitorDTO>;
  updateMonitor(
    uid: string,
    monitorId: string,
    params: { active: boolean }
  ): Promise<MonitorDTO | null>;
  deleteMonitor(uid: string, monitorId: string): Promise<boolean>;
  cleanupMonitorsOnDisconnect(accessToken: string, uid: string): Promise<void>;
  getUsage(uid: string, options?: { forceRefresh?: boolean }): Promise<UsageDTO>;
  invalidateUsage(uid: string): void;
  consumeDemoCredits?(uid: string, amount: number): void;
}
