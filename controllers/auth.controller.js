const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { normalizePhone, isValidPhone } = require('../utils/validators');

function getConfiguredSetupKey() {
  return String(process.env.ADMIN_SETUP_KEY || '').trim();
}

function matchesSetupKey(submittedKey, configuredKey) {
  if (!submittedKey || !configuredKey) return false;
  const submittedDigest = crypto.createHash('sha256').update(String(submittedKey)).digest();
  const configuredDigest = crypto.createHash('sha256').update(String(configuredKey)).digest();
  return crypto.timingSafeEqual(submittedDigest, configuredDigest);
}

function validateAccountFields({ fullName, phone, password, minPasswordLength = 6 }) {
  if (fullName.length < 2) {
    return 'Please enter your full name (at least 2 characters).';
  }
  if (!isValidPhone(phone)) {
    return 'Please enter a valid phone number (9–15 digits).';
  }
  if (password.length < minPasswordLength) {
    return `Password must be at least ${minPasswordLength} characters long.`;
  }
  return null;
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function sanitizeUser(user) {
  return {
    id: user.id,
    full_name: user.full_name,
    phone_number: user.phone_number,
    dorm_block_room: user.dorm_block_room || '',
    role: user.role,
    is_active: Boolean(user.is_active),
    created_at: user.created_at
  };
}

async function register(req, res, next) {
  try {
    const fullName = String(req.body.full_name || '').trim();
    const phone = normalizePhone(req.body.phone_number || '');
    const password = String(req.body.password || '');
    const dormBlockRoom = req.body.dorm_block_room
      ? String(req.body.dorm_block_room).trim()
      : null;

    const validationError = validateAccountFields({ fullName, phone, password, minPasswordLength: 6 });
    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    const [existing] = await pool.query(
      'SELECT id FROM users WHERE phone_number = ?',
      [phone]
    );
    if (existing.length) {
      return res.status(409).json({ error: 'An account with this phone number already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      `INSERT INTO users (full_name, phone_number, password_hash, dorm_block_room, role)
       VALUES (?, ?, ?, ?, 'customer')`,
      [fullName, phone, passwordHash, dormBlockRoom || null]
    );

    const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [result.insertId]);
    const user = rows[0];
    const token = signToken(user);

    res.status(201).json({
      token,
      user: sanitizeUser(user)
    });
  } catch (err) {
    next(err);
  }
}

async function loginWithRole(req, res, next, requiredRole = null) {
  try {
    const phone = normalizePhone(req.body.phone_number || '');
    const password = String(req.body.password || '');

    if (!phone || !password) {
      return res.status(400).json({ error: 'Phone number and password are required.' });
    }

    const [rows] = await pool.query(
      'SELECT * FROM users WHERE phone_number = ?',
      [phone]
    );

    if (!rows.length) {
      return res.status(401).json({ error: 'Invalid phone number or password.' });
    }

    const user = rows[0];
    if (!user.is_active) {
      return res.status(403).json({ error: 'This account is currently disabled.' });
    }

    if (requiredRole && user.role !== requiredRole) {
      return res.status(403).json({
        error: requiredRole === 'admin'
          ? 'This login is restricted to store administrators.'
          : 'Please use the Admin Portal to sign in as an administrator.'
      });
    }

    const matches = await bcrypt.compare(password, user.password_hash);
    if (!matches) {
      return res.status(401).json({ error: 'Invalid phone number or password.' });
    }

    const token = signToken(user);
    res.json({
      token,
      user: sanitizeUser(user)
    });
  } catch (err) {
    next(err);
  }
}

const login = (req, res, next) => loginWithRole(req, res, next, null);
const adminLogin = (req, res, next) => loginWithRole(req, res, next, 'admin');

async function getAdminSetupStatus(_req, res, next) {
  try {
    const [[{ count }]] = await pool.query(
      "SELECT COUNT(*) AS count FROM users WHERE role = 'admin'"
    );
    res.json({
      needsSetup: count === 0,
      setupConfigured: Boolean(getConfiguredSetupKey())
    });
  } catch (err) {
    next(err);
  }
}

async function setupAdmin(req, res, next) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [[{ count }]] = await conn.query(
      "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' FOR UPDATE"
    );
    if (count > 0) {
      await conn.rollback();
      return res.status(403).json({
        error: 'An administrator account already exists. Initial setup is permanently disabled.'
      });
    }

    const configuredKey = getConfiguredSetupKey();
    if (!configuredKey) {
      await conn.rollback();
      return res.status(503).json({
        error: 'Admin setup is not enabled on the server. Set ADMIN_SETUP_KEY in the server environment first.'
      });
    }

    const setupKey = String(req.body.setup_key || '').trim();
    if (!matchesSetupKey(setupKey, configuredKey)) {
      await conn.rollback();
      return res.status(403).json({ error: 'Invalid admin setup key.' });
    }

    const fullName = String(req.body.full_name || '').trim();
    const phone = normalizePhone(req.body.phone_number || '');
    const password = String(req.body.password || '');

    const validationError = validateAccountFields({ fullName, phone, password, minPasswordLength: 8 });
    if (validationError) {
      await conn.rollback();
      return res.status(400).json({ error: validationError });
    }

    const [existing] = await conn.query(
      'SELECT id FROM users WHERE phone_number = ? FOR UPDATE',
      [phone]
    );
    if (existing.length) {
      await conn.rollback();
      return res.status(409).json({
        error: 'This phone number is already used by another account. Please use a separate phone number for Admin access.'
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await conn.query(
      `INSERT INTO users (full_name, phone_number, password_hash, dorm_block_room, role)
       VALUES (?, ?, ?, ?, 'admin')`,
      [fullName, phone, passwordHash, 'Store Administration']
    );

    const [rows] = await conn.query('SELECT * FROM users WHERE id = ?', [result.insertId]);
    await conn.commit();

    const user = rows[0];
    const token = signToken(user);
    return res.status(201).json({
      token,
      user: sanitizeUser(user)
    });
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    conn.release();
  }
}

function logout(_req, res) {
  res.json({ message: 'Logged out successfully.' });
}

function getMe(req, res) {
  res.json({ user: sanitizeUser(req.user) });
}

module.exports = {
  register,
  login,
  adminLogin,
  getAdminSetupStatus,
  setupAdmin,
  logout,
  getMe,
  sanitizeUser
};
