const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { getEnvConfig } = require('./config/env');
const authRoutes = require('./routes/authRoutes');
const taskRoutes = require('./routes/taskRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const healthRoutes = require('./routes/healthRoutes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

function isSameOriginRequest(origin, req) {
  const host = req.headers.host;
  if (!host) {
    return false;
  }
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host === host;
  } catch {
    return false;
  }
}

function createCorsDelegate() {
  const config = getEnvConfig();
  const devOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173'];
  const allowedOrigins = new Set([
    ...config.corsOrigins,
    ...(config.nodeEnv !== 'production' ? devOrigins : []),
  ]);

  return (req, callback) => {
    const origin = req.headers.origin;
    const isAllowed =
      !origin ||
      allowedOrigins.has(origin) ||
      isSameOriginRequest(origin, req);

    callback(null, {
      origin: isAllowed,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      credentials: false,
    });
  };
}

function createApp() {
  const app = express();

  // Trust the local Nginx reverse proxy so req.ip and rate limiting use X-Forwarded-For accurately
  app.set('trust proxy', 1);

  // Security headers and JSON body parsing with safe size limits
  app.use(helmet());
  app.use(cors(createCorsDelegate()));
  app.use(express.json({ limit: '100kb' }));

  // REST API routes
  app.use('/api/health', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/dashboard', dashboardRoutes);

  // Fallback 404 and central error handler
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = {
  createApp,
};
