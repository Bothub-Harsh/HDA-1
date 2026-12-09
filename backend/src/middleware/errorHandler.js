const { getEnvConfig } = require('../config/env');

class AppError extends Error {
  constructor(message, statusCode = 500, errors = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errors = errors;
    this.isOperational = true;
  }
}

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

// Central Express error handler: ensures consistent JSON errors and hides stack traces in production
function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const { nodeEnv } = getEnvConfig();
  let statusCode = err.statusCode || 500;
  let message = err.message || 'An unexpected error occurred';
  let errors = err.errors || undefined;

  // Handle malformed JSON request bodies
  if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Invalid JSON payload';
  }

  // Map common PostgreSQL constraint/input error codes cleanly
  if (err.code === '23505') {
    statusCode = 409;
    message = 'A record with this value already exists';
  } else if (err.code === '22P02' || err.code === '23502' || err.code === '23514') {
    statusCode = 400;
    message = 'Invalid input data';
  }

  // Handle JWT verification errors if surfaced directly
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Invalid or expired authentication token';
  }

  if (statusCode >= 500) {
    console.error('[API Error]', err);
    if (nodeEnv === 'production') {
      message = 'Internal server error';
    }
  }

  const payload = {
    success: false,
    message,
  };

  if (errors) {
    payload.errors = errors;
  }

  return res.status(statusCode).json(payload);
}

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler,
};
