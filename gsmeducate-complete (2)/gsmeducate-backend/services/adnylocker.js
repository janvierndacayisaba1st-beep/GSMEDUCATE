// services/adnylocker.js
// Proxy to ADNYLOCKER API.
// Commission is computed HERE on your server only.
// Clients see only their price. ADNYLOCKER sees only the order ref.
const axios = require('axios');
require('dotenv').config();

const ENDPOINT = process.env.ADNYLOCKER_ENDPOINT;
const API_KEY  = process.env.ADNYLOCKER_API_KEY;
const MARKUP   = parseFloat(process.env.YOUR_MARKUP_PERCENT || 30) / 100;

// Calculate what you charge the client (with markup hidden)
function clientPrice(adnyCost) {
  return parseFloat((adnyCost * (1 + MARKUP)).toFixed(2));
}

// Strip all cost/commission fields before returning to client
function stripSensitiveFields(data) {
  const safe = { ...data };
  delete safe.cost;
  delete safe.price;
  delete safe.provider_price;
  delete safe.commission;
  delete safe.profit;
  delete safe.markup;
  delete safe.provider;
  delete safe.supplier;
  return safe;
}

// ── CHECK SERVICE AVAILABILITY ───────────────────────────────
async function checkService(serviceCode) {
  const res = await axios.get(`${ENDPOINT}/services/${serviceCode}`, {
    headers: { Authorization: `Bearer ${API_KEY}` },
    timeout: 10000,
  });
  return {
    available: res.data.available,
    adnyCost:  res.data.cost,
    clientPrice: clientPrice(res.data.cost),
    eta: res.data.eta || '1-10 minutes',
  };
}

// ── PLACE ORDER WITH ADNYLOCKER (called ONLY after payment confirmed) ─
async function placeOrder(order) {
  if (!ENDPOINT || !API_KEY) {
    throw new Error('ADNYLOCKER not configured. Set ADNYLOCKER_ENDPOINT and ADNYLOCKER_API_KEY in .env');
  }

  // We send only the anonymized service request — no client info, no pricing
  const payload = {
    service:  order.adny_service_code,
    quantity: order.quantity,
    target:   order.adny_target,           // e.g. IMEI, model number
    ref:      order.id,                    // your internal order ID only
  };

  const res = await axios.post(`${ENDPOINT}/orders`, payload, {
    headers: {
      Authorization:  `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
    },
    timeout: 15000,
  });

  const raw = res.data;

  return {
    adnyOrderId:   raw.order_id,
    adnyRawCost:   raw.cost,               // stored in DB, NEVER sent to client
    clientSafeData: stripSensitiveFields(raw),
    status:        raw.status || 'processing',
    delivery:      raw.delivery || null,
  };
}

// ── CHECK ORDER STATUS ───────────────────────────────────────
async function checkOrderStatus(adnyOrderId) {
  const res = await axios.get(`${ENDPOINT}/orders/${adnyOrderId}`, {
    headers: { Authorization: `Bearer ${API_KEY}` },
    timeout: 10000,
  });
  return {
    status:   res.data.status,
    delivery: res.data.delivery || null,
    clientSafeData: stripSensitiveFields(res.data),
  };
}

module.exports = { checkService, placeOrder, checkOrderStatus, clientPrice };
