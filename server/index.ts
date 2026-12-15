import { createApp } from './app.js';

const { app, config, database } = createApp();

const server = app.listen(config.port, () => {
  console.log(
    `[sidequest] listening on ${config.appOrigin} (port ${config.port}, demoMode=${config.demoMode})`
  );
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[sidequest] received ${signal}, shutting down gracefully...`);
  server.close(() => {
    database.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
