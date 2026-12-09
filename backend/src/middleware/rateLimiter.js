const rateLimit = require('express-rate-limit');

/**
 * Limits repeated login and registration attempts from a single IP address.
 * In AWS behind ALB + Nginx, app.set('trust proxy', 1) ensures req.ip reflects
 * the forwarded client IP rather than 127.0.0.1.
 */
function createAuthRateLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 25,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many authentication attempts. Please try again in 15 minutes.',
    },
  });
}

module.exports = {
  createAuthRateLimiter,
};
