// routes/auth.js — Register, Login, OTP
const express  = require('express');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const db       = require('../db/db');
const email    = require('../services/email');
const { requireAuth } = require('../middleware/auth');
const router   = express.Router();

// Generate 6-digit OTP
function makeOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// ── POST /api/auth/register/send-otp ─────────────────────────
// Step 1: validate fields, send OTP email
router.post('/register/send-otp', async (req, res) => {
  try {
    const { name, email: userEmail, password, phone, country } = req.body;
    if (!name || !userEmail || !password) {
      return res.status(400).json({ error: 'Name, email and password are required.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    // Check email not already taken
    const [rows] = await db.execute('SELECT id FROM users WHERE email = ?', [userEmail]);
    if (rows.length > 0) {
      return res.status(409).json({ error: 'This email is already registered. Please log in.' });
    }

    // Generate and store OTP (invalidate previous ones)
    const otp     = makeOTP();
    const expires = new Date(Date.now() + 60 * 1000); // 60 seconds
    await db.execute('DELETE FROM otp_codes WHERE email = ? AND purpose = ?', [userEmail, 'register']);
    await db.execute(
      'INSERT INTO otp_codes (email, code, purpose, expires_at) VALUES (?,?,?,?)',
      [userEmail, otp, 'register', expires]
    );

    // Send OTP email
    await email.sendOTP(userEmail, name, otp, 'register');

    res.json({ success: true, message: 'OTP sent to your email. You have 60 seconds.' });
  } catch (err) {
    console.error('[Auth] register/send-otp error:', err);
    res.status(500).json({ error: 'Could not send OTP. Try again.' });
  }
});

// ── POST /api/auth/register/verify ───────────────────────────
// Step 2: verify OTP and create account
router.post('/register/verify', async (req, res) => {
  try {
    const { name, email: userEmail, password, phone, country, otp } = req.body;
    if (!otp) return res.status(400).json({ error: 'OTP is required.' });

    // Validate OTP
    const [rows] = await db.execute(
      'SELECT * FROM otp_codes WHERE email = ? AND purpose = ? AND used = 0 AND expires_at > NOW() ORDER BY id DESC LIMIT 1',
      [userEmail, 'register']
    );
    if (rows.length === 0 || rows[0].code !== otp) {
      return res.status(400).json({ error: 'Invalid or expired OTP. Please request a new one.' });
    }

    // Mark OTP used
    await db.execute('UPDATE otp_codes SET used = 1 WHERE id = ?', [rows[0].id]);

    // Hash password and create user
    const hash = await bcrypt.hash(password, 12);
    const [result] = await db.execute(
      'INSERT INTO users (name, email, password_hash, phone, country, is_verified) VALUES (?,?,?,?,?,1)',
      [name, userEmail, hash, phone || null, country || 'Burundi']
    );

    const userId = result.insertId;
    const token  = jwt.sign(
      { id: userId, email: userEmail, name, role: 'client' },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    // Security notification
    await email.sendSecurityNotification(userEmail, name, 'login', {
      'Event': 'Account Created & First Login',
      'Date':  new Date().toLocaleString(),
      'IP':    req.ip,
    });

    res.json({ success: true, token, user: { id: userId, name, email: userEmail, role: 'client', balance: 0 } });
  } catch (err) {
    console.error('[Auth] register/verify error:', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

// ── POST /api/auth/login/send-otp ────────────────────────────
// Client login step 1: check credentials, send OTP
router.post('/login/send-otp', async (req, res) => {
  try {
    const { email: userEmail, password } = req.body;
    if (!userEmail || !password) return res.status(400).json({ error: 'Email and password required.' });

    const [rows] = await db.execute('SELECT * FROM users WHERE email = ?', [userEmail]);
    if (rows.length === 0) return res.status(401).json({ error: 'Invalid email or password.' });

    const user = rows[0];

    // Admin bypasses OTP — handled separately below
    const isAdmin = user.role === 'admin';

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid email or password.' });

    if (isAdmin) {
      // Admin: issue token directly, no OTP
      const token = jwt.sign(
        { id: user.id, email: user.email, name: user.name, role: 'admin' },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
      );
      await db.execute('UPDATE users SET last_login=NOW(), last_ip=? WHERE id=?', [req.ip, user.id]);
      return res.json({
        success: true,
        isAdmin: true,
        token,
        user: { id: user.id, name: user.name, email: user.email, role: 'admin', balance: parseFloat(user.balance) },
      });
    }

    // Client: send OTP
    const otp     = makeOTP();
    const expires = new Date(Date.now() + 60 * 1000);
    await db.execute('DELETE FROM otp_codes WHERE email = ? AND purpose = ?', [userEmail, 'login']);
    await db.execute(
      'INSERT INTO otp_codes (email, code, purpose, expires_at) VALUES (?,?,?,?)',
      [userEmail, otp, 'login', expires]
    );
    await email.sendOTP(userEmail, user.name, otp, 'login');

    res.json({ success: true, isAdmin: false, message: 'OTP sent to your email.' });
  } catch (err) {
    console.error('[Auth] login/send-otp error:', err);
    res.status(500).json({ error: 'Login failed. Try again.' });
  }
});

// ── POST /api/auth/login/verify ──────────────────────────────
// Client login step 2: verify OTP, issue token
router.post('/login/verify', async (req, res) => {
  try {
    const { email: userEmail, otp } = req.body;
    if (!userEmail || !otp) return res.status(400).json({ error: 'Email and OTP required.' });

    const [otpRows] = await db.execute(
      'SELECT * FROM otp_codes WHERE email = ? AND purpose = ? AND used = 0 AND expires_at > NOW() ORDER BY id DESC LIMIT 1',
      [userEmail, 'login']
    );
    if (otpRows.length === 0 || otpRows[0].code !== otp) {
      return res.status(400).json({ error: 'Invalid or expired OTP.' });
    }
    await db.execute('UPDATE otp_codes SET used = 1 WHERE id = ?', [otpRows[0].id]);

    const [rows] = await db.execute('SELECT * FROM users WHERE email = ?', [userEmail]);
    const user   = rows[0];

    const token = jwt.sign(
      { id: user.id, email: user.email, name: user.name, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    await db.execute('UPDATE users SET last_login=NOW(), last_ip=? WHERE id=?', [req.ip, user.id]);

    // Security notification email
    await email.sendSecurityNotification(user.email, user.name, 'login', {
      'Date': new Date().toLocaleString(),
      'IP':   req.ip,
    });

    res.json({
      success: true,
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, balance: parseFloat(user.balance) },
    });
  } catch (err) {
    console.error('[Auth] login/verify error:', err);
    res.status(500).json({ error: 'Verification failed.' });
  }
});

// ── GET /api/auth/me ─────────────────────────────────────────
// Get current user info (called on page load if token stored)
router.get('/me', requireAuth, async (req, res) => {
  try {
    const [rows] = await db.execute(
      'SELECT id, name, email, role, balance, phone, country, last_login, last_ip FROM users WHERE id = ?',
      [req.user.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'User not found.' });
    const u = rows[0];
    res.json({ ...u, balance: parseFloat(u.balance) });
  } catch (err) {
    res.status(500).json({ error: 'Could not load profile.' });
  }
});

module.exports = router;
