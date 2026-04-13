// routes/admin.js — Admin settings, user management
const express = require('express');
const db      = require('../db/db');
const { requireAdmin } = require('../middleware/auth');
const router  = express.Router();

// ── GET /api/admin/settings ───────────────────────────────────
router.get('/settings', requireAdmin, async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT setting_key, setting_value FROM settings');
    const settings = {};
    rows.forEach(r => { settings[r.setting_key] = r.setting_value; });
    // Never return the actual ADNYLOCKER key — show hint only
    delete settings.adny_real_key;
    res.json(settings);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── POST /api/admin/settings ──────────────────────────────────
router.post('/settings', requireAdmin, async (req, res) => {
  try {
    const allowed = ['binance_wallet', 'lumicash_number', 'whatsapp_number', 'adny_endpoint', 'site_name', 'maintenance_mode'];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        await db.execute(
          'INSERT INTO settings (setting_key, setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=?',
          [key, req.body[key], req.body[key]]
        );
      }
    }
    // ADNYLOCKER key goes to .env only (update it manually in .env and restart server)
    // Do NOT store real API keys in the database
    res.json({ success: true, message: 'Settings saved. Note: ADNYLOCKER key must be updated in your .env file.' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/admin/users ──────────────────────────────────────
router.get('/users', requireAdmin, async (req, res) => {
  try {
    const [rows] = await db.execute(
      'SELECT id, name, email, role, balance, phone, country, is_verified, last_login, created_at FROM users ORDER BY created_at DESC'
    );
    res.json(rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── POST /api/admin/users/:id/role ───────────────────────────
// Assign rank: client, reseller, big_reseller
router.post('/users/:id/role', requireAdmin, async (req, res) => {
  try {
    const { role } = req.body;
    const allowed = ['client', 'reseller', 'big_reseller'];
    if (!allowed.includes(role)) return res.status(400).json({ error: 'Invalid role.' });
    await db.execute('UPDATE users SET role=? WHERE id=?', [role, req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── POST /api/admin/users/:id/add-balance ────────────────────
router.post('/users/:id/add-balance', requireAdmin, async (req, res) => {
  try {
    const { amount } = req.body;
    await db.execute('UPDATE users SET balance = balance + ? WHERE id=?', [parseFloat(amount), req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/admin/pending-payments ──────────────────────────
// All orders awaiting Lumicash confirmation
router.get('/pending-payments', requireAdmin, async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT orders.*, users.name AS client_name, users.email AS client_email
       FROM orders JOIN users ON orders.user_id = users.id
       WHERE orders.payment_method = 'lumicash' AND orders.payment_status = 'confirming'
       ORDER BY orders.created_at DESC`
    );
    res.json(rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
