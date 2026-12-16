import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type Express, type Request, type Response } from 'express';
import { createOAuthRouter } from './auth/oauth.js';
import {
  DemoOAuthProvider,
  LiveOAuthProvider,
  TokenManager,
  type OAuthProvider,
} from './auth/tokenManager.js';
import { loadConfig, type AppConfig } from './config.js';
import type { ContextDevClient } from './context/client.js';
import { DemoContextDevClient } from './context/demoClient.js';
import { LiveContextDevClient } from './context/liveClient.js';
import { SidequestDatabase } from './db/database.js';
import { BrandService } from './domain/brandService.js';
import { DiscoveryService } from './domain/discoveryService.js';
import { PrepService } from './domain/prepService.js';
import { ResumeService } from './domain/resumeService.js';
import { createAdminRouter } from './routes/admin.js';
import { createDemoRouter } from './routes/demo.js';
import { createMeRouter } from './routes/me.js';
import { createOpportunitiesRouter } from './routes/opportunities.js';
import { createSettingsRouter } from './routes/settings.js';
import { createSetupRouter } from './routes/setup.js';
import { createWorkspaceRouter } from './routes/workspace.js';
import {
  createCsrfOriginMiddleware,
  errorHandlerMiddleware,
  noStoreMiddleware,
  securityHeadersMiddleware,
} from './security/middleware.js';

export interface CreateAppOptions {
  config?: AppConfig;
  database?: SidequestDatabase;
  oauthProvider?: OAuthProvider;
  tokenManager?: TokenManager;
  contextClient?: ContextDevClient;
  webDistDir?: string;
}

export interface SidequestAppContext {
  app: Express;
  config: AppConfig;
  database: SidequestDatabase;
  oauthProvider: OAuthProvider;
  tokenManager: TokenManager;
  contextClient: ContextDevClient;
  brandService: BrandService;
  discoveryService: DiscoveryService;
  prepService: PrepService;
  resumeService: ResumeService;
}

export function createApp(options: CreateAppOptions = {}): SidequestAppContext {
  const config = options.config ?? loadConfig();
  const database = options.database ?? new SidequestDatabase(config.databasePath);
  const oauthProvider =
    options.oauthProvider ??
    (config.demoMode ? new DemoOAuthProvider() : new LiveOAuthProvider(config));
  const tokenManager =
    options.tokenManager ??
    new TokenManager(database, config.dataKey, oauthProvider);
  const contextClient =
    options.contextClient ??
    (config.demoMode
      ? new DemoContextDevClient(database, tokenManager)
      : new LiveContextDevClient(config, tokenManager));

  const brandService = new BrandService(
    database,
    contextClient,
    config.contextLogoClientId
  );
  const discoveryService = new DiscoveryService(
    config,
    database,
    contextClient,
    brandService
  );
  const prepService = new PrepService(config, database, contextClient);
  const resumeService = new ResumeService(config, database, contextClient);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Global security headers on all routes
  app.use(securityHeadersMiddleware);
  app.use(cookieParser());

  // Route-scoped 8 MiB JSON body parser for 5 MiB base64 PDF/DOCX resume uploads MUST precede global 256 KB limit
  app.use('/api/workspace/resume', express.json({ limit: '8mb' }));
  app.use(express.json({ limit: '256kb' }));

  // No-store caching on all dynamic/authenticated endpoints
  app.use(['/api', '/auth', '/oauth'], noStoreMiddleware);

  // CSRF Origin validation on mutating /api/* and /auth/* requests
  const csrfMiddleware = createCsrfOriginMiddleware(config.appOrigin);
  app.use(['/api', '/auth'], csrfMiddleware);

  // Health checks
  const healthHandler = (_req: Request, res: Response): void => {
    res.status(200).json({ ok: true, demoMode: config.demoMode });
  };
  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);

  // Auth routes
  app.use(
    createOAuthRouter({
      config,
      database,
      oauthProvider,
      tokenManager,
      onDisconnectCleanup: (accessToken, uid) =>
        contextClient.cleanupMonitorsOnDisconnect(accessToken, uid),
      onAccountDisconnected: (uid) => {
        contextClient.invalidateUsage(uid);
        discoveryService.clearUserState(uid);
      },
    })
  );

  // Core API routes
  app.use(createMeRouter({ config, database, contextClient }));
  app.use(createSetupRouter({ database, discoveryService }));
  app.use(
    createOpportunitiesRouter({
      database,
      contextClient,
      discoveryService,
      prepService,
    })
  );
  app.use(
    createSettingsRouter({
      config,
      database,
      contextClient,
      discoveryService,
    })
  );
  app.use(
    createWorkspaceRouter({
      database,
      contextClient,
      discoveryService,
      prepService,
      resumeService,
      brandService,
    })
  );
  app.use(createAdminRouter({ config, database }));

  // Demo-only routes mounted STRICTLY when DEMO_MODE=true
  if (config.demoMode) {
    app.use(createDemoRouter({ database, contextClient }));
  }

  // Return JSON 404 for unknown /api/* routes before SPA fallback
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'API endpoint not found.',
      },
    });
  });

  // Production static SPA serving + fallback for client routes
  const webDistDir = options.webDistDir ?? path.resolve(process.cwd(), 'dist/web');
  const indexHtmlPath = path.join(webDistDir, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    app.use(express.static(webDistDir, { index: false }));
    app.get('*', (req: Request, res: Response, next) => {
      if (
        req.path.startsWith('/api') ||
        req.path.startsWith('/auth') ||
        req.path.startsWith('/oauth')
      ) {
        next();
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  app.use(errorHandlerMiddleware);

  return {
    app,
    config,
    database,
    oauthProvider,
    tokenManager,
    contextClient,
    brandService,
    discoveryService,
    prepService,
    resumeService,
  };
}
