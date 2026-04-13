// services/binance.js — BEP-20 USDT payment verification via BSCScan
const axios = require('axios');
require('dotenv').config();

const WALLET   = process.env.BINANCE_WALLET_ADDRESS;
const BSCSCAN  = process.env.BSCSCAN_API_KEY;
// BEP-20 USDT contract address on BSC Mainnet
const USDT_CONTRACT = '0x55d398326f99059fF775485246999027B3197955';
// Confirmations required before marking payment as confirmed
const REQUIRED_CONFIRMATIONS = 3;

// ── VERIFY A SPECIFIC PAYMENT ────────────────────────────────
// Checks BSCScan for a USDT transfer to your wallet matching the expected amount.
// Returns { confirmed: bool, txHash, amount, fromAddress }
async function verifyPayment(expectedAmountUSDT, windowMinutes = 30) {
  const url = `https://api.bscscan.com/api` +
    `?module=account&action=tokentx` +
    `&contractaddress=${USDT_CONTRACT}` +
    `&address=${WALLET}` +
    `&startblock=0&endblock=99999999` +
    `&sort=desc` +
    `&apikey=${BSCSCAN}`;

  const res = await axios.get(url, { timeout: 12000 });
  if (res.data.status !== '1') return { confirmed: false };

  const cutoff = Date.now() / 1000 - windowMinutes * 60;
  const expectedRaw = Math.round(expectedAmountUSDT * 1e18).toString();

  for (const tx of res.data.result) {
    if (
      tx.to.toLowerCase() === WALLET.toLowerCase() &&
      tx.value === expectedRaw &&
      parseInt(tx.timeStamp) > cutoff &&
      parseInt(tx.confirmations) >= REQUIRED_CONFIRMATIONS
    ) {
      return {
        confirmed:   true,
        txHash:      tx.hash,
        amount:      parseFloat(tx.value) / 1e18,
        fromAddress: tx.from,
        blockNumber: tx.blockNumber,
      };
    }
  }
  return { confirmed: false };
}

// ── POLL UNTIL PAYMENT ARRIVES (used by /api/payments/poll endpoint) ─
// This runs server-side; frontend polls /api/payments/poll every 10s.
async function pollForPayment(orderId, expectedAmount, db) {
  const result = await verifyPayment(expectedAmount);
  if (result.confirmed) {
    // Update order in DB
    await db.execute(
      `UPDATE orders SET payment_status='paid', tx_hash=?, fulfillment_status='processing' WHERE id=? AND payment_status='pending'`,
      [result.txHash, orderId]
    );
    return { confirmed: true, txHash: result.txHash };
  }
  return { confirmed: false };
}

module.exports = { verifyPayment, pollForPayment };
