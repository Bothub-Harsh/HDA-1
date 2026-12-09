const { Pool, types } = require('pg');
const { getEnvConfig } = require('./env');

// Keep PostgreSQL DATE values (OID 1082) as 'YYYY-MM-DD' strings instead of converting
// them to JS Date objects at local midnight, avoiding off-by-one timezone shifts.
types.setTypeParser(1082, (val) => val);

let pool = null;

function resolveSslConfig(databaseUrl, nodeEnv, dbSsl) {
  if (dbSsl === 'true') {
    return { rejectUnauthorized: false };
  }
  if (dbSsl === 'false') {
    return false;
  }

  try {
    const parsed = new URL(databaseUrl);
    const sslMode = parsed.searchParams.get('sslmode');
    const isLocalHost =
      parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';

    if (
      sslMode === 'require' ||
      sslMode === 'verify-ca' ||
      sslMode === 'verify-full' ||
      (nodeEnv === 'production' && !isLocalHost)
    ) {
      // Amazon RDS PostgreSQL enforces TLS by default.
      // For strict CA verification in high-compliance production setups, download the
      // AWS RDS global CA bundle and pass `ca: fs.readFileSync('/path/to/global-bundle.pem')`.
      return { rejectUnauthorized: false };
    }
  } catch {
    // Fall back to no SSL if URL parsing fails; Pool will surface connection errors cleanly.
  }

  return false;
}

function getPool() {
  if (pool) {
    return pool;
  }

  const config = getEnvConfig();
  const ssl = resolveSslConfig(config.databaseUrl, config.nodeEnv, config.dbSsl);

  // Strip sslmode from query string when we explicitly manage SSL config so pg
  // doesn't override rejectUnauthorized behavior unexpectedly.
  let connectionString = config.databaseUrl;
  try {
    const parsed = new URL(config.databaseUrl);
    if (parsed.searchParams.has('sslmode')) {
      parsed.searchParams.delete('sslmode');
      connectionString = parsed.toString();
    }
  } catch {
    // Keep original connectionString if URL constructor rejects it
  }

  pool = new Pool({
    connectionString,
    ssl,
    // Keep per-EC2 pool moderate so multiple Auto Scaling instances don't exhaust
    // Amazon RDS max_connections.
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });

  pool.on('error', (err) => {
    console.error('[PostgreSQL Pool Error]', err.message);
  });

  return pool;
}

function query(text, params) {
  return getPool().query(text, params);
}

async function checkDatabaseConnection() {
  await getPool().query('SELECT 1');
  return true;
}

async function closePool() {
  if (pool) {
    const activePool = pool;
    pool = null;
    await activePool.end();
  }
}

module.exports = {
  getPool,
  query,
  checkDatabaseConnection,
  closePool,
};
