// services/email.js — All email sending logic
const nodemailer = require('nodemailer');
require('dotenv').config();

const transporter = nodemailer.createTransport({
  host:   process.env.SMTP_HOST,
  port:   parseInt(process.env.SMTP_PORT) || 465,
  secure: process.env.SMTP_SECURE === 'true',
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

const FROM = `"${process.env.EMAIL_FROM_NAME || 'GSMEDUCATE'}" <${process.env.EMAIL_FROM}>`;

// ── SHARED HEADER/FOOTER ─────────────────────────────────────
function htmlWrap(title, body) {
  return `
  <!DOCTYPE html><html><head><meta charset="UTF-8">
  <style>
    body { font-family: Arial, sans-serif; background: #050b14; color: #e8f4fd; margin: 0; padding: 0; }
    .wrap { max-width: 560px; margin: 30px auto; background: #0a1628; border-radius: 12px; overflow: hidden; border: 1px solid rgba(0,230,118,0.2); }
    .header { background: linear-gradient(135deg,#050b14,#0d2545); padding: 28px; text-align: center; border-bottom: 1px solid rgba(0,230,118,0.2); }
    .logo { font-size: 22px; font-weight: 900; letter-spacing: 3px; color: #00e676; }
    .sub  { font-size: 11px; color: #7fa8c9; letter-spacing: 2px; margin-top: 4px; }
    .body { padding: 32px 28px; }
    h2   { color: #00e676; font-size: 18px; margin-top: 0; }
    p    { color: #c8dff0; line-height: 1.7; font-size: 14px; }
    .otp-box { background: #0d1e35; border: 2px dashed #00e676; border-radius: 10px; text-align: center; padding: 24px; margin: 24px 0; }
    .otp-code { font-size: 38px; font-weight: 900; letter-spacing: 12px; color: #00e676; font-family: monospace; }
    .otp-note  { font-size: 12px; color: #7fa8c9; margin-top: 8px; }
    .info-row  { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid rgba(255,255,255,0.05); font-size: 13px; }
    .label { color: #7fa8c9; }
    .value { color: #e8f4fd; font-weight: 700; }
    .warn  { background: rgba(229,57,53,0.1); border: 1px solid rgba(229,57,53,0.3); border-radius: 8px; padding: 14px; font-size: 12px; color: #ef9a9a; margin-top: 20px; }
    .footer { background: #050b14; padding: 16px 28px; text-align: center; font-size: 11px; color: #4a6b8a; }
  </style></head><body>
  <div class="wrap">
    <div class="header">
      <div class="logo">GSMEDUCATE</div>
      <div class="sub">ALL ABOUT TECHNOLOGY</div>
    </div>
    <div class="body">
      <h2>${title}</h2>
      ${body}
    </div>
    <div class="footer">© ${new Date().getFullYear()} GSMEDUCATE · gsmeducate.com · +257 68189000</div>
  </div>
  </body></html>`;
}

// ── 1. SEND OTP (login or register) ─────────────────────────
async function sendOTP(toEmail, toName, otpCode, purpose = 'login') {
  const subject = purpose === 'register'
    ? 'GSMEDUCATE — Verify your email to complete registration'
    : 'GSMEDUCATE — Your login OTP code';

  const body = `
    <p>Hello <strong>${toName || toEmail}</strong>,</p>
    <p>${purpose === 'register'
      ? 'You are creating a new GSMEDUCATE account. Enter the code below to verify your email address.'
      : 'A login attempt was made on your account. Use the code below to complete sign-in.'}</p>
    <div class="otp-box">
      <div class="otp-code">${otpCode}</div>
      <div class="otp-note">⏱ This code expires in <strong>60 seconds</strong></div>
    </div>
    <div class="warn">⚠ If you did not request this code, someone may be trying to access your account. Do NOT share this code with anyone.</div>`;

  await transporter.sendMail({ from: FROM, to: toEmail, subject, html: htmlWrap(subject, body) });
}

// ── 2. SECURITY NOTIFICATION (after login or payment) ───────
async function sendSecurityNotification(toEmail, toName, eventType, meta = {}) {
  const events = {
    login:      { icon: '🔐', title: 'New Login Detected',          color: '#00e676' },
    payment:    { icon: '💳', title: 'Payment Confirmed',           color: '#ffd600' },
    api_view:   { icon: '🔑', title: 'API Address Viewed',          color: '#ff9800' },
    order_done: { icon: '✅', title: 'Your Order Has Been Fulfilled', color: '#00e676' },
  };
  const ev = events[eventType] || events.login;
  const subject = `GSMEDUCATE Security — ${ev.title}`;

  const rows = Object.entries(meta).map(([k, v]) =>
    `<div class="info-row"><span class="label">${k}</span><span class="value">${v}</span></div>`
  ).join('');

  const body = `
    <p>Hello <strong>${toName}</strong>,</p>
    <p>${ev.icon} <strong>${ev.title}</strong> was recorded on your GSMEDUCATE account.</p>
    ${rows ? `<div style="margin:20px 0">${rows}</div>` : ''}
    <div class="warn">⚠ If this was NOT you, contact us immediately at <strong>gsmeducate@gmail.com</strong> or WhatsApp <strong>+257 68189000</strong>.</div>`;

  await transporter.sendMail({ from: FROM, to: toEmail, subject, html: htmlWrap(subject, body) });
}

// ── 3. ORDER CONFIRMATION (sent to client after payment) ─────
async function sendOrderConfirmation(toEmail, toName, order) {
  const subject = `GSMEDUCATE — Order ${order.id} Confirmed`;
  const rows = `
    <div class="info-row"><span class="label">Order ID</span><span class="value">${order.id}</span></div>
    <div class="info-row"><span class="label">Service</span><span class="value">${order.service_type}</span></div>
    <div class="info-row"><span class="label">Amount Paid</span><span class="value">$${parseFloat(order.total_amount).toFixed(2)} USDT</span></div>
    <div class="info-row"><span class="label">Payment Method</span><span class="value">${order.payment_method?.toUpperCase()}</span></div>
    <div class="info-row"><span class="label">Status</span><span class="value">✅ Processing</span></div>
    <div class="info-row"><span class="label">Date</span><span class="value">${new Date().toLocaleString()}</span></div>`;

  const body = `
    <p>Hello <strong>${toName}</strong>,</p>
    <p>Your payment has been confirmed and your order is now being processed. Estimated delivery: <strong>1–10 minutes</strong>.</p>
    <div style="margin:20px 0">${rows}</div>
    <p>You can track your order in your <strong>Client Dashboard → Order History</strong>.</p>`;

  await transporter.sendMail({ from: FROM, to: toEmail, subject, html: htmlWrap(subject, body) });
}

// ── 4. LUMICASH PENDING — notify admin ───────────────────────
async function notifyAdminLumicash(order, screenshotPath) {
  const subject = `[ACTION REQUIRED] Lumicash Payment — Order ${order.id}`;
  const body = `
    <p>A client has submitted a Lumicash payment screenshot for confirmation.</p>
    <div class="info-row"><span class="label">Order ID</span><span class="value">${order.id}</span></div>
    <div class="info-row"><span class="label">User Email</span><span class="value">${order.user_email}</span></div>
    <div class="info-row"><span class="label">Amount</span><span class="value">${order.total_amount} USDT</span></div>
    <p>Log in to the <strong>Admin Panel → Payments</strong> tab to confirm or reject this payment.</p>
    <p>Screenshot path: <code>${screenshotPath}</code></p>`;

  await transporter.sendMail({
    from: FROM,
    to: [process.env.ADMIN_EMAIL, process.env.ADMIN_EMAIL_2].filter(Boolean).join(','),
    subject,
    html: htmlWrap(subject, body),
  });
}

// ── 5. ORDER FULFILLED — notify client ───────────────────────
async function sendOrderFulfilled(toEmail, toName, order, result) {
  const subject = `GSMEDUCATE — Order ${order.id} Completed ✅`;
  const body = `
    <p>Hello <strong>${toName}</strong>,</p>
    <p>Great news! Your order has been successfully fulfilled.</p>
    <div class="info-row"><span class="label">Order ID</span><span class="value">${order.id}</span></div>
    <div class="info-row"><span class="label">Service</span><span class="value">${order.service_type}</span></div>
    ${result?.delivery ? `<div class="info-row"><span class="label">Delivery</span><span class="value">${result.delivery}</span></div>` : ''}
    <p>View details in your <strong>Client Dashboard → Order History</strong>.</p>`;

  await transporter.sendMail({ from: FROM, to: toEmail, subject, html: htmlWrap(subject, body) });
}

module.exports = { sendOTP, sendSecurityNotification, sendOrderConfirmation, notifyAdminLumicash, sendOrderFulfilled };
