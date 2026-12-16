import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  appOrigin: string;
  databasePath: string;
  demoMode: boolean;
  dataKey: Buffer;
  contextClientId: string;
  contextClientSecret: string;
  contextRedirectUri: string;
  contextAuthorizeUrl: string;
  contextTokenUrl: string;
  contextRevokeUrl: string;
  contextApiBaseUrl: string;
  contextScopes: string;
  contextLogoClientId: string;
  adminSecret: string;
  contextAffiliateUrl: string;
}

export const CONTEXT_AUTHORIZE_URL = 'https://www.context.dev/oauth2/authorize';
export const CONTEXT_TOKEN_URL = 'https://www.context.dev/oauth2/token';
export const CONTEXT_REVOKE_URL = 'https://www.context.dev/oauth2/revoke';
export const CONTEXT_API_BASE_URL = 'https://api.context.dev/v1';
export const CONTEXT_SCOPES = 'profile data:execute monitors:write logs:read';

function loadDotEnvIfPresent(env: NodeJS.ProcessEnv): void {
  const envFile = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envFile)) return;
  const content = fs.readFileSync(envFile, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (env[key] === undefined) {
      env[key] = val;
    }
  }
}

export function parseDataKey(raw: string): Buffer {
  const trimmed = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  const b64 = Buffer.from(trimmed, 'base64');
  if (b64.length === 32 && b64.toString('base64').replace(/=+$/, '') === trimmed.replace(/=+$/, '')) {
    return b64;
  }
  throw new Error('DATA_KEY must be a 32-byte key encoded as 64 hex chars or 44 base64 chars');
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, skipDotEnv = false): AppConfig {
  if (!skipDotEnv) {
    loadDotEnvIfPresent(env);
  }

  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT: ${env.PORT}`);
  }

  const nodeEnv = env.NODE_ENV || 'development';
  const demoMode = (env.DEMO_MODE ?? 'true').toLowerCase() !== 'false';
  const appOrigin = (env.APP_ORIGIN || `http://localhost:${port}`).replace(/\/+$/, '');
  const databasePath = env.DATABASE_PATH || env.SQLITE_PATH || './data/sidequest.sqlite';

  let dataKey: Buffer;
  if (env.DATA_KEY && env.DATA_KEY.trim().length > 0) {
    dataKey = parseDataKey(env.DATA_KEY);
  } else if (demoMode) {
    dataKey = crypto.createHash('sha256').update('sidequest-demo-mode-ephemeral-key-v1').digest();
  } else {
    throw new Error('DATA_KEY is required when DEMO_MODE=false');
  }

  const contextClientId = (env.CONTEXT_CLIENT_ID || '').trim();
  const contextClientSecret = (env.CONTEXT_CLIENT_SECRET || '').trim();
  const contextRedirectUri = (
    env.CONTEXT_REDIRECT_URI || `${appOrigin}/oauth/callback`
  ).trim();

  if (!demoMode) {
    const missing: string[] = [];
    if (!contextClientId) missing.push('CONTEXT_CLIENT_ID');
    if (!contextClientSecret) missing.push('CONTEXT_CLIENT_SECRET');
    if (!contextRedirectUri) missing.push('CONTEXT_REDIRECT_URI');
    if (missing.length > 0) {
      throw new Error(
        `Missing required environment variables for live mode (DEMO_MODE=false): ${missing.join(', ')}`
      );
    }
  }

  return {
    port,
    nodeEnv,
    appOrigin,
    databasePath,
    demoMode,
    dataKey,
    contextClientId: contextClientId || 'demo_sidequest_client',
    contextClientSecret: contextClientSecret || 'demo_sidequest_secret',
    contextRedirectUri,
    contextAuthorizeUrl: CONTEXT_AUTHORIZE_URL,
    contextTokenUrl: CONTEXT_TOKEN_URL,
    contextRevokeUrl: CONTEXT_REVOKE_URL,
    contextApiBaseUrl: CONTEXT_API_BASE_URL,
    contextScopes: CONTEXT_SCOPES,
    contextLogoClientId: (env.CONTEXT_LOGO_CLIENT_ID || '').trim(),
    adminSecret: (env.ADMIN_SECRET || '').trim(),
    contextAffiliateUrl: (env.CONTEXT_AFFILIATE_URL || '').trim(),
  };
}
