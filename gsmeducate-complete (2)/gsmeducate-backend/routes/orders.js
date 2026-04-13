// routes/orders.js — Order creation, payment, fulfillment
const express  = require('express');
const db       = require('../db/db');
const upload   = require('../middleware/upload');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const emailSvc = require('../services/email');
const adny     = require('../services/adnylocker');
const binance  = require('../services/binance');
const router   = express.Router();

// ── POST /api/orders/create ───────────────────────────────────
// Client creates an order (no API call to ADNYLOCKER yet)
router.post('/create', requireAuth, async (req, res) => {
  try {
    const { serviceType, serviceRefId, details, quantity, unitPrice, paymentMethod } = req.body;
    if (!serviceType || !unitPrice || !paymentMethod) {
      return res.status(400).json({ error: 'Missing required order fields.' });
    }

    const qty   = parseInt(quantity) || 1;
    const total = parseFloat((unitPrice * qty).toFixed(2));
    const orderId = `GSM-${Date.now()}`;

    await db.execute(
      `INSERT INTO orders (id, user_id, service_type, service_ref_id, details, quantity, unit_price, total_amount, payment_method, payment_status, fulfillment_status)
       VALUES (?,?,?,?,?,?,?,?,?,'pending','pending')`,
      [orderId, req.user.id, serviceType, serviceRefId || null, JSON.stringify(details || {}), qty, unitPrice, total, paymentMethod]
    );

    // Return order + payment instructions
    const walletAddress = process.env.BINANCE_WALLET_ADDRESS;
    res.json({
      success: true,
      orderId,
      total,
      paymentMethod,
      binanceWallet: paymentMethod === 'binance' ? walletAddress : null,
      lumicashNumber: paymentMethod === 'lumicash' ? process.env.LUMICASH_NUMBER : null,
    });
  } catch (err) {
    console.error('[Orders] create error:', err);
    res.status(500).json({ error: 'Could not create order.' });
  }
});

// ── GET /api/orders/poll/:orderId ─────────────────────────────
// Frontend polls this every 10s to check if Binance payment landed
router.get('/poll/:orderId', requireAuth, async (req, res) => {
  try {
    const [rows] = await db.execute(
      'SELECT * FROM orders WHERE id = ? AND user_id = ?',
      [req.params.orderId, req.user.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Order not found.' });
    const order = rows[0];

    if (order.payment_status === 'paid') {
      return res.json({ confirmed: true, status: order.fulfillment_status });
    }

    if (order.payment_method === 'binance' && order.payment_status === 'pending') {
      const result = await binance.pollForPayment(order.id, parseFloat(order.total_amount), db);
      if (result.confirmed) {
        // Fulfill order now
        await fulfillOrder(order, req.user);
        return res.json({ confirmed: true, txHash: result.txHash, status: 'processing' });
      }
    }

    res.json({ confirmed: false, status: order.payment_status });
  } catch (err) {
    console.error('[Orders] poll error:', err);
    res.status(500).json({ error: 'Poll failed.' });
  }
});

// ── POST /api/orders/lumicash-upload ─────────────────────────
// Client uploads Lumicash screenshot
router.post('/lumicash-upload', requireAuth, upload.single('screenshot'), async (req, res) => {
  try {
    const { orderId } = req.body;
    if (!orderId || !req.file) return res.status(400).json({ error: 'Order ID and screenshot required.' });

    const [rows] = await db.execute(
      'SELECT * FROM orders WHERE id = ? AND user_id = ? AND payment_method = ?',
      [orderId, req.user.id, 'lumicash']
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Order not found.' });

    const screenshotPath = req.file.filename;
    await db.execute(
      `UPDATE orders SET lumicash_screenshot = ?, payment_status = 'confirming' WHERE id = ?`,
      [screenshotPath, orderId]
    );

    // Notify admin by email
    await emailSvc.notifyAdminLumicash(
      { ...rows[0], user_email: req.user.email },
      screenshotPath
    );

    res.json({ success: true, message: 'Screenshot received. Admin will confirm within 1–30 minutes.' });
  } catch (err) {
    console.error('[Orders] lumicash-upload error:', err);
    res.status(500).json({ error: 'Upload failed.' });
  }
});

// ── POST /api/orders/admin-confirm-lumicash ───────────────────
// Admin confirms a Lumicash payment → triggers fulfillment
router.post('/admin-confirm-lumicash', requireAdmin, async (req, res) => {
  try {
    const { orderId, action } = req.body; // action: 'confirm' | 'reject'
    const [rows] = await db.execute(
      'SELECT orders.*, users.email AS user_email, users.name AS user_name FROM orders JOIN users ON orders.user_id = users.id WHERE orders.id = ?',
      [orderId]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Order not found.' });
    const order = rows[0];

    if (action === 'reject') {
      await db.execute(`UPDATE orders SET payment_status='failed' WHERE id=?`, [orderId]);
      return res.json({ success: true, message: 'Order rejected.' });
    }

    // Confirm payment
    await db.execute(
      `UPDATE orders SET payment_status='paid', fulfillment_status='processing' WHERE id=?`,
      [orderId]
    );

    // Notify client
    await emailSvc.sendOrderConfirmation(order.user_email, order.user_name, order);

    // Fulfill via ADNYLOCKER
    await fulfillOrder(order, { email: order.user_email, name: order.user_name });

    res.json({ success: true, message: 'Payment confirmed and order is being fulfilled.' });
  } catch (err) {
    console.error('[Orders] admin-confirm-lumicash error:', err);
    res.status(500).json({ error: 'Confirmation failed.' });
  }
});

// ── GET /api/orders/history ───────────────────────────────────
// Client order history
router.get('/history', requireAuth, async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT id, service_type, quantity, unit_price, total_amount, payment_method,
              payment_status, fulfillment_status, created_at
       FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
      [req.user.id]
    );
    // Never return adny_cost or adny_response to client
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Could not load order history.' });
  }
});

// ── GET /api/orders/admin-all ─────────────────────────────────
// Admin: see all orders
router.get('/admin-all', requireAdmin, async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT orders.*, users.name AS client_name, users.email AS client_email
       FROM orders JOIN users ON orders.user_id = users.id
       ORDER BY orders.created_at DESC LIMIT 100`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Could not load orders.' });
  }
});

// ── INTERNAL: Fulfill order via ADNYLOCKER ────────────────────
async function fulfillOrder(order, user) {
  try {
    const details = typeof order.details === 'string' ? JSON.parse(order.details) : (order.details || {});
    const result  = await adny.placeOrder({
      id:                order.id,
      adny_service_code: details.adnyServiceCode || order.service_type,
      adny_target:       details.target || '',
      quantity:          order.quantity,
    });

    // Save ADNYLOCKER response (including cost) in DB — never sent to client
    await db.execute(
      `UPDATE orders SET fulfillment_status='completed', adny_response=? WHERE id=?`,
      [JSON.stringify(result), order.id]
    );

    // Email client — only clean data, no ADNYLOCKER pricing
    await emailSvc.sendOrderFulfilled(user.email, user.name, order, result.clientSafeData);

  } catch (err) {
    console.error('[Orders] fulfillOrder error for', order.id, ':', err.message);
    await db.execute(`UPDATE orders SET fulfillment_status='failed' WHERE id=?`, [order.id]);
  }
}

module.exports = router;
