const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { getEnvConfig } = require('../config/env');
const { AppError } = require('../middleware/errorHandler');

// Cost factor 10 provides strong protection while keeping CPU load low on small EC2 instances (e.g., t3.micro)
const BCRYPT_SALT_ROUNDS = 10;

// Valid bcrypt hash used when an email is not found so login timing stays consistent
const DUMMY_PASSWORD_HASH =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

function signToken(user) {
  const { jwtSecret, jwtExpiresIn } = getEnvConfig();
  return jwt.sign(
    {
      sub: String(user.id),
      email: user.email,
    },
    jwtSecret,
    { expiresIn: jwtExpiresIn }
  );
}

async function register({ name, email, password }) {
  const existing = await db.query(
    'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
    [email]
  );

  if (existing.rows.length > 0) {
    throw new AppError('An account with this email already exists', 409);
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

  try {
    const { rows } = await db.query(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, created_at`,
      [name, email, passwordHash]
    );

    const user = rows[0];
    const token = signToken(user);

    return { user, token };
  } catch (err) {
    if (err.code === '23505') {
      throw new AppError('An account with this email already exists', 409);
    }
    throw err;
  }
}

async function login({ email, password }) {
  const { rows } = await db.query(
    `SELECT id, name, email, password_hash, created_at
     FROM users
     WHERE LOWER(email) = LOWER($1)`,
    [email]
  );

  const record = rows[0];
  const passwordHash = record ? record.password_hash : DUMMY_PASSWORD_HASH;
  const isValid = await bcrypt.compare(password, passwordHash);

  if (!record || !isValid) {
    throw new AppError('Invalid email or password', 401);
  }

  const user = {
    id: record.id,
    name: record.name,
    email: record.email,
    created_at: record.created_at,
  };
  const token = signToken(user);

  return { user, token };
}

async function findUserById(userId) {
  const { rows } = await db.query(
    'SELECT id, name, email, created_at FROM users WHERE id = $1',
    [userId]
  );
  return rows[0] || null;
}

module.exports = {
  register,
  login,
  findUserById,
};
