// setup.js — Run ONCE after first install to create the admin account.
// Usage: node setup.js
require('dotenv').config();
const bcrypt = require('bcryptjs');
const db     = require('./db/db');
const readline = require('readline');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

function ask(question) {
  return new Promise(resolve => rl.question(question, resolve));
}

async function run() {
  console.log('\n==============================');
  console.log('  GSMEDUCATE — First-time Setup');
  console.log('==============================\n');

  const name     = await ask('Admin full name [Admin]: ') || 'Admin';
  const email    = await ask('Admin email [admin@gsmeducate.com]: ') || 'admin@gsmeducate.com';
  const password = await ask('Admin password (min 8 chars): ');

  if (!password || password.length < 8) {
    console.error('❌ Password too short. Exiting.');
    process.exit(1);
  }

  const hash = await bcrypt.hash(password, 12);

  // Delete existing admin and insert new one
  await db.execute('DELETE FROM users WHERE role = ?', ['admin']);
  await db.execute(
    'INSERT INTO users (name, email, password_hash, role, is_verified) VALUES (?,?,?,?,1)',
    [name, email, hash, 'admin']
  );

  console.log(`\n✅ Admin account created!`);
  console.log(`   Email:    ${email}`);
  console.log(`   Password: (hidden)`);
  console.log('\n👉 You can now start the server: node server.js\n');
  rl.close();
  process.exit(0);
}

run().catch(err => {
  console.error('Setup failed:', err.message);
  process.exit(1);
});
