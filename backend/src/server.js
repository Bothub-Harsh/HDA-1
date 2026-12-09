const { validateEnv } = require('./config/env');
const { checkDatabaseConnection, closePool } = require('./config/db');
const { createApp } = require('./app');

async function startServer() {
  const config = validateEnv();
  const app = createApp();

  try {
    await checkDatabaseConnection();
    console.log('[DB] PostgreSQL connection verified.');
  } catch (err) {
    console.warn(
      `[DB Warning] Initial PostgreSQL check failed (${err.message}). /api/health will report disconnected until the database is reachable.`
    );
  }

  const server = app.listen(config.port, config.host, () => {
    console.log(
      `[Server] CloudTask API listening on http://${config.host}:${config.port} (${config.nodeEnv})`
    );
  });

  // Graceful shutdown ensures in-flight requests and DB connections close cleanly
  // during EC2 Auto Scaling Group scale-in or systemd restarts.
  const shutdown = async (signal) => {
    console.log(`[Server] Received ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      try {
        await closePool();
        console.log('[Server] PostgreSQL pool closed. Exiting.');
        process.exit(0);
      } catch (err) {
        console.error('[Server] Error closing PostgreSQL pool:', err.message);
        process.exit(1);
      }
    });

    setTimeout(() => {
      console.error('[Server] Forced shutdown after timeout.');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('[Startup Error]', err.message);
  process.exit(1);
});
