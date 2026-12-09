const jwt = require('jsonwebtoken');
const { getEnvConfig } = require('../config/env');
const authService = require('../services/authService');
const { AppError } = require('./errorHandler');

/**
 * Verifies the Bearer JWT on protected routes and attaches the authenticated
 * user record to req.user.
 */
async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Authentication required', 401));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError('Authentication required', 401));
  }

  try {
    const { jwtSecret } = getEnvConfig();
    const decoded = jwt.verify(token, jwtSecret);
    const userId = Number(decoded.sub);

    if (!Number.isInteger(userId) || userId <= 0) {
      return next(new AppError('Invalid authentication token', 401));
    }

    const user = await authService.findUserById(userId);
    if (!user) {
      return next(new AppError('User account no longer exists', 401));
    }

    req.user = user;
    return next();
  } catch {
    return next(new AppError('Invalid or expired authentication token', 401));
  }
}

module.exports = {
  requireAuth,
};
