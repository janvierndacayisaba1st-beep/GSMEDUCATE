// server.js — GSMEDUCATE Express Backend
// Run: node server.js (production) | nodemon server.js (development)
require('dotenv').config();
const express     = require('express');
const cors        = require('cors');
const helmet      = require('helmet');
const rateLimit   = require('express-rate-limit');
const path        = require('path');

const authRoutes     = require('./routes/auth');
const orderRoutes    = require('./routes/orders');
const productRoutes  = require('./routes/products');
const adminRoutes    = require('./routes/admin');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── SECURITY HEADERS ─────────────────────────────────────────
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// ── CORS ─────────────────────────────────────────────────────
app.use(cors({
  origin: process.env.FRONTEND_URL || '*',
  methods: ['GET','POST','PUT','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization'],
}));

// ── BODY PARSING ─────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ── RATE LIMITING ─────────────────────────────────────────────
const globalLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 300, message: { error: 'Too many requests.' } });
const authLimit   = rateLimit({ windowMs: 15 * 60 * 1000, max: 20,  message: { error: 'Too many auth attempts. Wait 15 minutes.' } });
const otpLimit    = rateLimit({ windowMs: 60 * 1000,       max: 3,   message: { error: 'Too many OTP requests. Wait 1 minute.' } });

app.use(globalLimit);
app.use('/api/auth', authLimit);
app.use('/api/auth/register/send-otp', otpLimit);
app.use('/api/auth/login/send-otp', otpLimit);

// ── STATIC FILES (Lumicash screenshots — admin only) ─────────
// Uploads are NOT public — serve only after admin auth check
app.use('/uploads', (req, res, next) => {
  // Basic protection — in production, add proper auth middleware here
  const referer = req.headers.referer || '';
  if (!referer.includes('admin')) return res.status(403).send('Access denied.');
  next();
}, express.static(path.join(__dirname, process.env.UPLOAD_DIR || 'uploads')));

// ── ROUTES ───────────────────────────────────────────────────
app.use('/api/auth',     authRoutes);
app.use('/api/orders',   orderRoutes);
app.use('/api',          productRoutes);
app.use('/api/admin',    adminRoutes);

// ── HEALTH CHECK ─────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'GSMEDUCATE API', time: new Date().toISOString() });
});

// ── SERVE STATIC ASSETS ─────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ── ADMIN PORTAL (private URL — not linked anywhere on the site) ─
// Admin bookmarks: https://gsmeducate.com/staff-portal
app.get('/staff-portal', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'staff-portal.html'));
});

// ── MAIN FRONTEND (all other routes → gsmeducate.html) ───────
app.get('*', (req, res) => {
  const indexPath = path.join(__dirname, 'public', 'gsmeducate.html');
  if (require('fs').existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(404).json({ error: 'Frontend not found. Place gsmeducate.html in /public.' });
  }
});

// ── GLOBAL ERROR HANDLER ─────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[Server Error]', err.message);
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'File too large.' });
  res.status(500).json({ error: 'Internal server error.' });
});

// ── START ─────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 GSMEDUCATE API running on port ${PORT}`);
  console.log(`   Health check: http://localhost:${PORT}/health`);
  console.log(`   Environment:  ${process.env.NODE_ENV || 'development'}\n`);
});
