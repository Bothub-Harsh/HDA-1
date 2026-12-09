const db = require('../config/db');

async function getHealth(req, res) {
  try {
    await db.checkDatabaseConnection();
    return res.status(200).json({
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[Health Check Failed]', err.message);
    return res.status(503).json({
      status: 'error',
      database: 'disconnected',
      timestamp: new Date().toISOString(),
    });
  }
}

module.exports = {
  getHealth,
};
