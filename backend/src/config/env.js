const path = require('path');
const dotenv = require('dotenv');

// Load environment variables from backend/.env if present.
// In AWS production, environment variables may also be injected by systemd or launch scripts.
dotenv.config({
  path: path.resolve(__dirname, '../../.env'),
  quiet: true,
});

function parseCorsOrigins(rawValue) {
  if (!rawValue || !rawValue.trim()) {
    return [];
  }
  return rawValue
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function getEnvConfig() {
  const port = Number.parseInt(process.env.PORT || '3000', 10);

  return {
    port: Number.isNaN(port) ? 3000 : port,
    host: process.env.HOST || '127.0.0.1',
    nodeEnv: process.env.NODE_ENV || 'development',
    databaseUrl: process.env.DATABASE_URL || '',
    jwtSecret: process.env.JWT_SECRET || '',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
    corsOrigins: parseCorsOrigins(process.env.CORS_ORIGIN),
    dbSsl: process.env.DB_SSL,
  };
}

/**
 * Validates required environment variables at startup so misconfigured
 * deployments fail fast with clear diagnostics.
 */
function validateEnv({ requireJwt = true, requireDatabase = true } = {}) {
  const config = getEnvConfig();
  const missing = [];

  if (requireDatabase && !config.databaseUrl) {
    missing.push('DATABASE_URL');
  }
  if (requireJwt && !config.jwtSecret) {
    missing.push('JWT_SECRET');
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. Check backend/.env or your systemd EnvironmentFile.`
    );
  }

  if (requireJwt && config.jwtSecret.length < 32) {
    if (config.nodeEnv === 'production') {
      throw new Error(
        'JWT_SECRET must be at least 32 characters long in production.'
      );
    }
    console.warn(
      '[Security Warning] JWT_SECRET is shorter than 32 characters. Generate a stronger secret before deploying to AWS.'
    );
  }

  return config;
}

module.exports = {
  getEnvConfig,
  validateEnv,
};
