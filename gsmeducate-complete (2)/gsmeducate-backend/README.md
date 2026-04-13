# GSMEDUCATE — Backend Deployment Guide

Complete step-by-step instructions to go live.

---

## What's Inside

```
gsmeducate-backend/
├── server.js              ← Main Express server (entry point)
├── setup.js               ← First-time admin account creator
├── package.json
├── .env.example           ← Copy to .env and fill your values
├── db/
│   ├── schema.sql         ← Run this to create your database
│   └── db.js              ← MySQL connection pool
├── routes/
│   ├── auth.js            ← Register, Login, OTP
│   ├── orders.js          ← Orders, payments, Binance poll, Lumicash upload
│   ├── products.js        ← Products, solutions, credits, rentals, remote, tutorials, forum
│   └── admin.js           ← Settings, user management, pending payments
├── middleware/
│   ├── auth.js            ← JWT verification
│   └── upload.js          ← Multer file upload handler
├── services/
│   ├── email.js           ← All email sending (OTP, security alerts, order confirmation)
│   ├── adnylocker.js      ← ADNYLOCKER API proxy (commission protected)
│   └── binance.js         ← BEP-20 USDT payment verification
├── uploads/               ← Lumicash screenshots (auto-created)
└── public/
    └── gsmeducate.html    ← Place your frontend file here
```

---

## Step 1 — Choose a Hosting Provider

You need a VPS or shared hosting that supports Node.js.

| Provider       | Recommended Plan        | Notes                        |
|----------------|-------------------------|------------------------------|
| Hostinger      | Business or Cloud       | Affordable, supports Node.js |
| DigitalOcean   | Basic Droplet $6/mo     | Full VPS, easiest setup      |
| Contabo        | Cloud VPS S             | Very cheap, good for Africa  |
| Railway.app    | Starter ($5/mo)         | Easiest deploy, no config    |

---

## Step 2 — Install Requirements on Your Server

Connect to your server via SSH, then run:

```bash
# Install Node.js 20 (LTS)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install MySQL
sudo apt install mysql-server -y
sudo mysql_secure_installation

# Install PM2 (keeps your server running 24/7)
sudo npm install -g pm2
```

---

## Step 3 — Upload Your Files

Upload the entire `gsmeducate-backend/` folder to your server.
You can use FileZilla (FTP), SCP, or Git.

```bash
# Example using SCP from your computer
scp -r gsmeducate-backend/ user@your-server-ip:/var/www/gsmeducate/
```

---

## Step 4 — Set Up the Database

```bash
# Log into MySQL
sudo mysql -u root -p

# Inside MySQL:
CREATE DATABASE gsmeducate_db CHARACTER SET utf8mb4;
CREATE USER 'gsmeducate_user'@'localhost' IDENTIFIED BY 'your_strong_password';
GRANT ALL PRIVILEGES ON gsmeducate_db.* TO 'gsmeducate_user'@'localhost';
FLUSH PRIVILEGES;
EXIT;

# Run the schema file to create all tables
mysql -u gsmeducate_user -p gsmeducate_db < /var/www/gsmeducate/db/schema.sql
```

---

## Step 5 — Configure Environment Variables

```bash
cd /var/www/gsmeducate

# Copy the example file
cp .env.example .env

# Edit it with your real values
nano .env
```

Fill in every value. The most important ones:

```env
DB_USER=gsmeducate_user
DB_PASSWORD=your_strong_password
DB_NAME=gsmeducate_db

JWT_SECRET=paste_a_long_random_string_here_minimum_64_characters

SMTP_HOST=smtp.gmail.com
SMTP_USER=gsmeducate@gmail.com
SMTP_PASS=your_gmail_app_password   ← NOT your regular password, use App Password

BINANCE_WALLET_ADDRESS=your_BEP20_wallet_address
BSCSCAN_API_KEY=get_free_key_at_bscscan.com

ADNYLOCKER_ENDPOINT=https://api.adnylocker.com/v1
ADNYLOCKER_API_KEY=your_adnylocker_key

FRONTEND_URL=https://gsmeducate.com
```

### How to get a Gmail App Password:
1. Go to your Google Account → Security
2. Enable 2-Step Verification
3. Search "App passwords" → Create one for "Mail"
4. Paste the 16-character code as `SMTP_PASS`

---

## Step 6 — Install Dependencies

```bash
cd /var/www/gsmeducate
npm install
```

---

## Step 7 — Create the Admin Account

Run this once to create your admin login:

```bash
node setup.js
```

It will ask for your admin name, email, and password.
Use a strong password — you can change it later in your profile.

---

## Step 8 — Place the Frontend File

```bash
mkdir -p /var/www/gsmeducate/public
# Copy your gsmeducate.html into the public folder
cp /path/to/gsmeducate.html /var/www/gsmeducate/public/
```

---

## Step 9 — Start the Server

```bash
# Start with PM2 (runs forever, restarts on crash)
pm2 start server.js --name gsmeducate

# Save PM2 config so it restarts after reboot
pm2 save
pm2 startup

# Check it is running
pm2 status
pm2 logs gsmeducate
```

---

## Step 10 — Point Your Domain

In your domain registrar (e.g. Namecheap, GoDaddy), set:

```
A Record:  gsmeducate.com  →  your_server_ip
A Record:  www             →  your_server_ip
```

Then install Nginx as a reverse proxy:

```bash
sudo apt install nginx -y

sudo nano /etc/nginx/sites-available/gsmeducate
```

Paste this inside:

```nginx
server {
    listen 80;
    server_name gsmeducate.com www.gsmeducate.com;

    client_max_body_size 10M;

    location / {
        proxy_pass         http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header   Upgrade $http_upgrade;
        proxy_set_header   Connection 'upgrade';
        proxy_set_header   Host $host;
        proxy_set_header   X-Real-IP $remote_addr;
        proxy_cache_bypass $http_upgrade;
    }
}
```

```bash
# Enable the site
sudo ln -s /etc/nginx/sites-available/gsmeducate /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

---

## Step 11 — Enable HTTPS (Free SSL)

```bash
sudo apt install certbot python3-certbot-nginx -y
sudo certbot --nginx -d gsmeducate.com -d www.gsmeducate.com
```

Follow the prompts. Your site will now be available at `https://gsmeducate.com`.

---

## Step 12 — Test Everything

Open your browser and check:

- `https://gsmeducate.com` — homepage loads
- `https://gsmeducate.com/health` — returns `{"status":"ok"}`
- Register a new client account — OTP email arrives
- Log in as admin (email you set in setup.js) — goes directly to admin panel, no OTP
- Log in as client — OTP email arrives, enter it to log in
- Place a test order with Binance — payment polling starts
- Place a test order with Lumicash — upload screenshot, check admin panel

---

## API Reference

| Method | Endpoint                              | Auth      | Description                        |
|--------|---------------------------------------|-----------|------------------------------------|
| POST   | /api/auth/register/send-otp           | None      | Send OTP to new client email       |
| POST   | /api/auth/register/verify             | None      | Verify OTP and create account      |
| POST   | /api/auth/login/send-otp              | None      | Check credentials, send client OTP |
| POST   | /api/auth/login/verify                | None      | Verify OTP, get token              |
| GET    | /api/auth/me                          | Client    | Get current user info              |
| POST   | /api/orders/create                    | Client    | Create new order                   |
| GET    | /api/orders/poll/:orderId             | Client    | Poll Binance payment status        |
| POST   | /api/orders/lumicash-upload           | Client    | Upload payment screenshot          |
| GET    | /api/orders/history                   | Client    | Client order history               |
| POST   | /api/orders/admin-confirm-lumicash    | Admin     | Confirm or reject Lumicash payment |
| GET    | /api/orders/admin-all                 | Admin     | All orders                         |
| GET    | /api/products                         | None      | Shop products                      |
| GET    | /api/solutions                        | None      | MDM solutions list                 |
| GET    | /api/credits                          | None      | Credit tools                       |
| GET    | /api/rentals                          | None      | Rental tools                       |
| GET    | /api/remote                           | None      | Remote services                    |
| GET    | /api/tutorials                        | None      | Tutorials (filter by ?level=)      |
| GET    | /api/forum                            | None      | Approved forum topics              |
| POST   | /api/forum                            | Client    | Submit new topic (pending)         |
| POST   | /api/forum/:id/moderate               | Admin     | Approve or reject topic            |
| GET    | /api/admin/settings                   | Admin     | Get site settings                  |
| POST   | /api/admin/settings                   | Admin     | Save site settings                 |
| GET    | /api/admin/users                      | Admin     | All users                          |
| POST   | /api/admin/users/:id/role             | Admin     | Set client rank                    |
| GET    | /api/admin/pending-payments           | Admin     | Lumicash awaiting confirmation     |

---

## Security Notes

- ADNYLOCKER API key is stored only in `.env` — never in the database
- Commission is computed server-side only — clients and ADNYLOCKER never see it
- ADNYLOCKER is contacted only after payment is confirmed
- All client passwords are hashed with bcrypt (12 rounds)
- JWT tokens expire after 7 days
- OTP codes expire after 60 seconds and can only be used once
- Lumicash screenshot files are not publicly accessible
- Rate limiting blocks brute force on auth endpoints

---

## Common Issues

**Email not sending:**
Make sure you are using a Gmail App Password, not your regular password.
Also check that "Less secure app access" is not needed — App Passwords bypass this.

**MySQL connection refused:**
Check `DB_HOST`, `DB_USER`, `DB_PASSWORD` in `.env`.
Run `sudo systemctl status mysql` to confirm MySQL is running.

**Port 3000 not accessible:**
Make sure Nginx is running and port 80/443 is open in your firewall:
`sudo ufw allow 'Nginx Full'`

**PM2 process keeps crashing:**
Check logs: `pm2 logs gsmeducate --lines 50`
Most likely a missing `.env` value or database connection issue.

---

## Contact & Support

- Website: gsmeducate.com
- Gmail: gsmeducate@gmail.com
- WhatsApp: +257 68189000
