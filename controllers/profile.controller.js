const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { normalizePhone, isValidPhone } = require('../utils/validators');
const { sanitizeUser } = require('./auth.controller');

async function getProfile(req, res) {
  res.json({ user: sanitizeUser(req.user) });
}

async function updateProfile(req, res, next) {
  try {
    const fullName = String(req.body.full_name || '').trim();
    const phone = normalizePhone(req.body.phone_number || '');
    const dormBlockRoom = req.body.dorm_block_room !== undefined
      ? (String(req.body.dorm_block_room).trim() || null)
      : req.user.dorm_block_room;

    if (fullName.length < 2) {
      return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    }
    if (!isValidPhone(phone)) {
      return res.status(400).json({ error: 'Please enter a valid phone number.' });
    }

    const [conflict] = await pool.query(
      'SELECT id FROM users WHERE phone_number = ? AND id != ?',
      [phone, req.user.id]
    );
    if (conflict.length) {
      return res.status(409).json({ error: 'That phone number is already used by another account.' });
    }

    await pool.query(
      'UPDATE users SET full_name = ?, phone_number = ?, dorm_block_room = ? WHERE id = ?',
      [fullName, phone, dormBlockRoom, req.user.id]
    );

    const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
    res.json({ user: sanitizeUser(rows[0]) });
  } catch (err) {
    next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const currentPassword = String(req.body.current_password || '');
    const newPassword = String(req.body.new_password || '');

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }

    const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    const valid = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!valid) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, req.user.id]);

    res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getProfile,
  updateProfile,
  changePassword
};
