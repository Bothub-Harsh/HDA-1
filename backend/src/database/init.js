const fs = require('fs');
const path = require('path');
const { validateEnv } = require('../config/env');
const { getPool, closePool } = require('../config/db');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

async function runMigrations() {
  validateEnv({ requireJwt: false, requireDatabase: true });
  const pool = getPool();
  const client = await pool.connect();

  try {
    // Track applied SQL migrations so running db:migrate repeatedly is safe across deployments
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((file) => file.endsWith('.sql'))
      .sort();

    if (files.length === 0) {
      console.log('[DB Migrate] No SQL migration files found.');
      return;
    }

    const { rows: appliedRows } = await client.query(
      'SELECT filename FROM schema_migrations'
    );
    const applied = new Set(appliedRows.map((row) => row.filename));

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`[DB Migrate] Skipping already applied migration: ${file}`);
        continue;
      }

      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      console.log(`[DB Migrate] Applying migration: ${file}`);

      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (filename) VALUES ($1)',
          [file]
        );
        await client.query('COMMIT');
        console.log(`[DB Migrate] Successfully applied: ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    console.log('[DB Migrate] Database schema is up to date.');
  } finally {
    client.release();
    await closePool();
  }
}

if (require.main === module) {
  runMigrations().catch((err) => {
    console.error('[DB Migrate Error]', err.message);
    process.exit(1);
  });
}

module.exports = { runMigrations };
