import type {
  BuilderStage,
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

export interface ScrapeResult {
  url: string;
  markdown: string;
  json: ScrapedOpportunityJson;
  changes?: {
    changed: boolean;
    summary: string | null;
  };
}

export interface SearchParams {
  query: string;
  limit?: number;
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
  query: string;
  urls?: string[];
  mode: 'fast' | 'ultra';
  jsonFormat?: Record<string, unknown>;
}

export interface AnswersResult {
  answer: string;
  structured?: PrepBriefSectionsDTO | Record<string, unknown>;
  sources?: string[];
}

export interface BrandRetrieveResult {
  domain: string;
  name: string;
  logoUrl: string | null;
  accentColor: string;
}

export interface ContextDevClient {
  scrape(uid: string, params: ScrapeParams): Promise<ScrapeResult>;
  search(uid: string, params: SearchParams): Promise<SearchResultItem[]>;
  answers(uid: string, params: AnswersParams): Promise<AnswersResult>;
  brandRetrieve(uid: string, domain: string): Promise<BrandRetrieveResult>;
  listMonitors(uid: string): Promise<MonitorDTO[]>;
  createMonitor(
    uid: string,
    params: { label: string; target: string; kind: 'default' | 'custom' }
  ): Promise<MonitorDTO>;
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
