# CloudTask AWS Deployment Guide

This guide walks through deploying **CloudTask** onto AWS using **Amazon VPC**, **Application Load Balancer (ALB)**, **Auto Scaling Group (ASG)** of **Ubuntu Server 24.04 EC2** instances, **Nginx**, and **Amazon RDS for PostgreSQL**.

---

## 1. Target AWS Architecture

```text
Internet
   |
   v
[Application Load Balancer]  (Public Subnets, HTTP :80 / HTTPS :443)
   |   Health check: GET /api/health -> expects HTTP 200
   v
[Auto Scaling Group - Ubuntu 24.04 EC2 Instances] (Private or Public Subnets)
   |   Nginx (:80)
   |     |-- /        -> serves /var/www/cloudtask/frontend/dist
   |     |-- /api/    -> proxies to Express at 127.0.0.1:3000
   v
[Amazon RDS PostgreSQL] (Private Subnets, Port 5432)
```

### Why this application scales across multiple EC2 instances cleanly
- **Stateless authentication:** JWT tokens are signed with `JWT_SECRET` and verified by any EC2 instance without sticky sessions or local session files.
- **Centralized persistence:** All users and tasks live in Amazon RDS PostgreSQL (never in local EC2 storage).
- **Local loopback isolation:** Express binds to `127.0.0.1:3000`, so external traffic must enter via Nginx on port `80`.
- **Trust proxy & graceful shutdown:** Express sets `trust proxy = 1` for accurate client IP rate limiting behind Nginx and closes the RDS connection pool cleanly on `SIGTERM` during ASG scale-in.

---

## 2. Security Groups Design

Create three security groups in your VPC:

1. **`cloudtask-alb-sg`**
   - Inbound: TCP `80` (and `443` if using ACM TLS certificate) from `0.0.0.0/0`
   - Outbound: TCP `80` to `cloudtask-ec2-sg`

2. **`cloudtask-ec2-sg`**
   - Inbound: TCP `80` **only** from `cloudtask-alb-sg` (plus optional TCP `22` from your personal IP or use AWS Systems Manager Session Manager instead of SSH)
   - Outbound: All traffic (or TCP `5432` to `cloudtask-rds-sg` + `443` for package updates)

3. **`cloudtask-rds-sg`**
   - Inbound: TCP `5432` **only** from `cloudtask-ec2-sg`
   - Never expose RDS publicly (`Publicly accessible = No`)

---

## 3. Provision Amazon RDS PostgreSQL

1. Open **Amazon RDS -> Create database**.
2. Choose **PostgreSQL** (PostgreSQL 16 recommended).
3. Set DB instance identifier (e.g., `cloudtask-db`), master username (e.g., `cloudtask_admin`), and a strong password.
4. Set initial database name to `cloudtask` under **Additional configuration**.
5. Place in private subnets and attach `cloudtask-rds-sg`.
6. Once **Available**, note the **Endpoint** (e.g., `cloudtask-db.abc123.us-east-1.rds.amazonaws.com`).

---

## 4. Provision & Configure Ubuntu Server 24.04 EC2 Instance

Launch an Ubuntu Server 24.04 LTS EC2 instance (e.g., `t3.small` or `t3.micro`) with `cloudtask-ec2-sg`.

### 4.1 Install Node.js 24 LTS, Nginx, and Git

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg nginx git

# Install Node.js 24.x via NodeSource
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs

node -v
npm -v
nginx -v
```

### 4.2 Deploy Application Files

```bash
sudo mkdir -p /var/www/cloudtask
sudo chown -R "$USER":"$USER" /var/www/cloudtask

# Copy or clone your repository into /var/www/cloudtask
# Example: git clone <your-repo-url> /var/www/cloudtask
cd /var/www/cloudtask

# Install backend production dependencies
cd /var/www/cloudtask/backend
npm ci --omit=dev

# Install frontend dependencies and build the static React bundle
cd /var/www/cloudtask/frontend
npm ci
npm run build
```

Verify `/var/www/cloudtask/frontend/dist/index.html` exists after `npm run build`.

### 4.3 Configure Production Environment Variables

Store production secrets outside the repository directory in `/etc/cloudtask/backend.env` with strict permissions.

Generate a strong 64-byte hex `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Create `/etc/cloudtask/backend.env`:

```bash
sudo mkdir -p /etc/cloudtask
sudo tee /etc/cloudtask/backend.env > /dev/null <<'EOF'
PORT=3000
HOST=127.0.0.1
NODE_ENV=production
DATABASE_URL=postgresql://cloudtask_admin:YOUR_RDS_PASSWORD@YOUR_RDS_ENDPOINT:5432/cloudtask?sslmode=require
JWT_SECRET=PASTE_YOUR_GENERATED_64_BYTE_HEX_SECRET_HERE
JWT_EXPIRES_IN=1d
EOF

sudo chown root:www-data /etc/cloudtask/backend.env
sudo chmod 640 /etc/cloudtask/backend.env
sudo chown -R www-data:www-data /var/www/cloudtask
```

> **Note on optional variables:** `DB_SSL` (defaults to auto-enabling TLS for non-local hosts in production) and `CORS_ORIGIN` (comma-separated origins, unnecessary when Nginx serves frontend + `/api` on the same domain) can also be added to `/etc/cloudtask/backend.env` if needed.

### 4.4 Initialize Amazon RDS Schema

Run the PostgreSQL migration once from the EC2 instance (pointing to `/etc/cloudtask/backend.env`):

```bash
cd /var/www/cloudtask/backend
sudo -u www-data bash -c 'set -a && source /etc/cloudtask/backend.env && set +a && npm run db:migrate'
```

### 4.5 Configure systemd Service for Express

```bash
sudo cp /var/www/cloudtask/deployment/cloudtask-backend.service /etc/systemd/system/cloudtask-backend.service
sudo systemctl daemon-reload
sudo systemctl enable --now cloudtask-backend
sudo systemctl status cloudtask-backend
```

Verify the backend listens on `127.0.0.1:3000` and connects to RDS:

```bash
curl -s http://127.0.0.1:3000/api/health
```

Expected output:

```json
{"status":"ok","database":"connected","timestamp":"..."}
```

### 4.6 Configure Nginx Reverse Proxy

```bash
sudo cp /var/www/cloudtask/deployment/nginx.conf /etc/nginx/sites-available/cloudtask
sudo ln -sf /etc/nginx/sites-available/cloudtask /etc/nginx/sites-enabled/cloudtask
sudo rm -f /etc/nginx/sites-enabled/default

sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx
```

Verify Nginx proxies `/api/health` and serves the React SPA on port `80`:

```bash
curl -s http://127.0.0.1/api/health
curl -I http://127.0.0.1/
```

---

## 5. Application Load Balancer & Auto Scaling Group

1. **Create a Golden AMI** from your configured, verified EC2 instance (or automate steps 4.1–4.6 in Launch Template User Data + pull secrets from AWS Secrets Manager / SSM Parameter Store).
   - **Important:** Do **not** run `db:migrate` concurrently from every EC2 boot without care if using User Data, or note that `init.js` tracks `schema_migrations` inside transactions. Running migrations during CI/CD or from one instance before AMI creation is cleanest.
2. **Create Target Group (`cloudtask-tg`):**
   - Target type: **Instances**
   - Protocol / Port: **HTTP : 80**
   - Health check path: **`/api/health`**
   - Healthy threshold: `2`, Unhealthy threshold: `3`, Interval: `30s`, Matcher: `200`
3. **Create Application Load Balancer (`cloudtask-alb`):**
   - Scheme: **Internet-facing**
   - Subnets: at least two public subnets across different Availability Zones
   - Security group: `cloudtask-alb-sg`
   - Listener: **HTTP : 80** (and **HTTPS : 443** with ACM certificate redirecting HTTP -> HTTPS for real-world production) forwarding to `cloudtask-tg`.
4. **Create Launch Template & Auto Scaling Group:**
   - Launch Template uses your Golden AMI and `cloudtask-ec2-sg`.
   - Attach ASG to `cloudtask-tg` with **ELB health checks** enabled.
   - Set Minimum = `2` (across 2 AZs for high availability), Desired = `2`, Maximum = `4`.
5. **Test in Browser:**
   - Open `http://<your-alb-dns-name>` in your browser.
   - Register an account, create tasks, and terminate one EC2 instance in the ASG to verify zero-loss persistence in RDS and automatic ASG replacement!
