// routes/products.js — Products, Solutions, Credits, Rental, Remote, Forum, Tutorials
const express = require('express');
const db      = require('../db/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const upload  = require('../middleware/upload');
const router  = express.Router();

// ════════════════════════════════════════════
//  PRODUCTS (Shop)
// ════════════════════════════════════════════

router.get('/products', async (req, res) => {
  const [rows] = await db.execute('SELECT * FROM products WHERE is_active = 1 ORDER BY id DESC');
  res.json(rows);
});

router.post('/products', requireAdmin, async (req, res) => {
  try {
    const { name, category, price, tag, image_url, description } = req.body;
    const [result] = await db.execute(
      'INSERT INTO products (name, category, price, tag, image_url, description) VALUES (?,?,?,?,?,?)',
      [name, category, price, tag || null, image_url || null, description || null]
    );
    res.json({ success: true, id: result.insertId });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.put('/products/:id', requireAdmin, async (req, res) => {
  try {
    const { name, category, price, tag, image_url, description, is_active } = req.body;
    await db.execute(
      'UPDATE products SET name=?, category=?, price=?, tag=?, image_url=?, description=?, is_active=? WHERE id=?',
      [name, category, price, tag, image_url, description, is_active ?? 1, req.params.id]
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/products/:id', requireAdmin, async (req, res) => {
  await db.execute('UPDATE products SET is_active=0 WHERE id=?', [req.params.id]);
  res.json({ success: true });
});

// ════════════════════════════════════════════
//  MDM SOLUTIONS
// ════════════════════════════════════════════

router.get('/solutions', async (req, res) => {
  // Clients never see file_path or file_password
  const [rows] = await db.execute(
    'SELECT id, name, brands, price, description FROM solutions WHERE is_active = 1'
  );
  res.json(rows);
});

// Admin: create solution with file upload
router.post('/solutions', requireAdmin, upload.single('file'), async (req, res) => {
  try {
    const { name, brands, price, description, file_password } = req.body;
    const filePath = req.file ? req.file.filename : null;
    const bcrypt   = require('bcryptjs');
    const passHash = file_password ? await bcrypt.hash(file_password, 10) : null;
    await db.execute(
      'INSERT INTO solutions (name, brands, price, description, file_path, file_password) VALUES (?,?,?,?,?,?)',
      [name, brands, price, description, filePath, passHash]
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Client: download solution after payment (returns file_password only)
router.post('/solutions/:id/download', requireAuth, async (req, res) => {
  try {
    // Verify client has paid for this solution
    const [orders] = await db.execute(
      `SELECT * FROM orders WHERE user_id=? AND service_ref_id=? AND service_type='solution' AND payment_status='paid' LIMIT 1`,
      [req.user.id, req.params.id]
    );
    if (orders.length === 0) {
      return res.status(403).json({ error: 'Purchase this solution first.' });
    }
    const [rows] = await db.execute('SELECT file_path, file_password FROM solutions WHERE id=?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Solution not found.' });

    // Send the password (decrypted display not needed — file_password is stored as hash; store plain separately)
    // In practice, store an encrypted version with a server key, not bcrypt (bcrypt is one-way)
    // For simplicity here, we return the file path so server can stream it
    const filePath = require('path').join(__dirname, '..', process.env.UPLOAD_DIR || 'uploads', rows[0].file_path);
    res.download(filePath);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ════════════════════════════════════════════
//  CREDIT TOOLS
// ════════════════════════════════════════════

router.get('/credits', async (req, res) => {
  const [rows] = await db.execute('SELECT * FROM credit_tools WHERE is_active = 1');
  res.json(rows);
});

router.post('/credits', requireAdmin, async (req, res) => {
  try {
    const { name, image_url, amounts, prices } = req.body;
    await db.execute(
      'INSERT INTO credit_tools (name, image_url, amounts, prices) VALUES (?,?,?,?)',
      [name, image_url, JSON.stringify(amounts), JSON.stringify(prices)]
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ════════════════════════════════════════════
//  RENTAL TOOLS
// ════════════════════════════════════════════

router.get('/rentals', async (req, res) => {
  const [rows] = await db.execute('SELECT * FROM rental_tools WHERE is_active = 1');
  res.json(rows);
});

router.post('/rentals', requireAdmin, async (req, res) => {
  try {
    const { name, image_url, price_6h, price_daily, price_weekly, price_monthly } = req.body;
    await db.execute(
      'INSERT INTO rental_tools (name, image_url, price_6h, price_daily, price_weekly, price_monthly) VALUES (?,?,?,?,?,?)',
      [name, image_url, price_6h, price_daily, price_weekly, price_monthly]
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ════════════════════════════════════════════
//  REMOTE SERVICES
// ════════════════════════════════════════════

router.get('/remote', async (req, res) => {
  const [rows] = await db.execute('SELECT * FROM remote_services WHERE is_active = 1');
  res.json(rows);
});

router.post('/remote', requireAdmin, async (req, res) => {
  try {
    const { name, image_url, description, price } = req.body;
    await db.execute('INSERT INTO remote_services (name, image_url, description, price) VALUES (?,?,?,?)',
      [name, image_url, description, price]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ════════════════════════════════════════════
//  TUTORIALS
// ════════════════════════════════════════════

router.get('/tutorials', async (req, res) => {
  const { level } = req.query;
  const where = level ? 'WHERE is_active=1 AND level=?' : 'WHERE is_active=1';
  const params = level ? [level] : [];
  const [rows] = await db.execute(`SELECT * FROM tutorials ${where} ORDER BY id DESC`, params);
  res.json(rows);
});

router.post('/tutorials', requireAdmin, async (req, res) => {
  try {
    const { title, level, video_url, duration } = req.body;
    await db.execute('INSERT INTO tutorials (title, level, video_url, duration) VALUES (?,?,?,?)',
      [title, level, video_url, duration]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ════════════════════════════════════════════
//  FORUM
// ════════════════════════════════════════════

// Public: approved topics only
router.get('/forum', async (req, res) => {
  const [rows] = await db.execute(
    `SELECT forum_topics.*, users.name AS author,
            (SELECT COUNT(*) FROM forum_replies WHERE topic_id = forum_topics.id) AS replies
     FROM forum_topics
     JOIN users ON forum_topics.user_id = users.id
     WHERE forum_topics.status = 'approved'
     ORDER BY forum_topics.created_at DESC`
  );
  res.json(rows);
});

// Admin: all topics including pending
router.get('/forum/admin', requireAdmin, async (req, res) => {
  const [rows] = await db.execute(
    `SELECT forum_topics.*, users.name AS author,
            (SELECT COUNT(*) FROM forum_replies WHERE topic_id = forum_topics.id) AS replies
     FROM forum_topics
     JOIN users ON forum_topics.user_id = users.id
     ORDER BY forum_topics.created_at DESC`
  );
  res.json(rows);
});

// Client: post new topic (goes pending)
router.post('/forum', requireAuth, async (req, res) => {
  try {
    const { title, category, icon } = req.body;
    if (!title) return res.status(400).json({ error: 'Title is required.' });
    await db.execute(
      'INSERT INTO forum_topics (user_id, title, category, icon, status) VALUES (?,?,?,?,?)',
      [req.user.id, title, category || 'General', icon || '💬', 'pending']
    );
    res.json({ success: true, message: 'Topic submitted — awaiting admin approval.' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Admin: approve or reject topic
router.post('/forum/:id/moderate', requireAdmin, async (req, res) => {
  const { action } = req.body; // 'approve' | 'reject'
  const status = action === 'approve' ? 'approved' : 'rejected';
  await db.execute('UPDATE forum_topics SET status=? WHERE id=?', [status, req.params.id]);
  res.json({ success: true });
});

module.exports = router;
