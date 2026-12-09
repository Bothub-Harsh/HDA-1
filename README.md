# CloudTask — Full-Stack AWS-Ready Task Management Application

**CloudTask** is a production-minded full-stack SaaS Task Management application built with **React + Vite + Tailwind CSS** on the frontend, **Node.js + Express** on the backend, and **PostgreSQL** for persistent relational storage.

It is specifically architected to run locally during development and deploy cleanly onto **AWS** behind an **Application Load Balancer**, **Auto Scaling Group** of **Ubuntu Server 24.04 EC2** instances running **Nginx**, and **Amazon RDS for PostgreSQL**.

---

## Architecture Overview

```text
Development (Local):
  React + Vite (:5173) --[Vite /api proxy]--> Express API (127.0.0.1:3000) --> Local PostgreSQL (:5432)

Production (AWS):
  Browser --> ALB (:80/:443) --> EC2 Nginx (:80)
                                    |-- /      --> Static React dist/
                                    |-- /api/  --> Express API (127.0.0.1:3000) --> Amazon RDS PostgreSQL (:5432)
```

---

## Project Structure

```text
cloudtask/
|-- frontend/
|   |-- public/
|   |   |-- favicon.svg
|   |-- src/
|   |   |-- api/            # Axios client, auth & task API wrappers
|   |   |-- components/     # Layout, modals, badges, icons, route guards
|   |   |-- context/        # AuthContext (JWT) & ToastContext
|   |   |-- pages/          # Login, Register, Dashboard, Tasks
|   |   |-- App.jsx
|   |   |-- index.css
|   |   |-- main.jsx
|   |-- index.html
|   |-- package.json
|   |-- vite.config.js
|
|-- backend/
|   |-- src/
|   |   |-- config/         # Environment validation & pg Pool (local + RDS SSL)
|   |   |-- controllers/    # HTTP request/response handlers
|   |   |-- database/
|   |   |   |-- migrations/ # SQL schema migration files (001_init.sql)
|   |   |   |-- init.js     # Transaction-safe migration runner
|   |   |-- middleware/     # JWT auth, rate limiter, validation, error handler
|   |   |-- routes/         # Express route definitions
|   |   |-- services/       # Auth & Task PostgreSQL queries
|   |   |-- app.js          # Express app factory (testable without listening)
|   |   |-- server.js       # HTTP listener on HOST:PORT + graceful shutdown
|   |-- tests/
|   |   |-- api.test.js     # Automated REST API & ownership tests
|   |-- .env.example
|   |-- package.json
|
|-- deployment/
|   |-- nginx.conf                  # Nginx port 80 static + /api/ proxy config
|   |-- cloudtask-backend.service   # Ubuntu systemd service unit
|   |-- README.md                   # Complete AWS EC2 + ALB + ASG + RDS guide
|
|-- .gitignore
|-- README.md
```

---

## Features & Security Highlights

- **Authentication:** Registration, login, logout, bcrypt password hashing (`10` salt rounds), and stateless JWT authentication (`GET /api/auth/me` verification).
- **Dashboard:** Real-time summary counts (Total, Pending, In Progress, Completed), completion percentage, overdue count, and recent tasks with quick status updates.
- **Task Management:** Create, view, edit, delete, inline status transitions (`Pending`, `In Progress`, `Completed`), priority levels (`Low`, `Medium`, `High`), due dates, search, status/priority filtering, and sorting.
- **Security Controls:**
  - User ownership enforced on every task query (`WHERE id = $1 AND user_id = $2`).
  - Parameterized SQL queries across all database calls (`pg`).
  - Input validation with structured `400` responses.
  - Authentication route rate limiting (`express-rate-limit`) with `trust proxy = 1` for Nginx/ALB compatibility.
  - HTTP security headers (`helmet`), CORS configuration, and production stack-trace suppression.

---

## Local Development Setup

### Prerequisites
- **Node.js** 20+ (tested on Node.js 24 LTS) and **npm**
- **PostgreSQL** 14+ running locally on port `5432`

### 1. Create the PostgreSQL Database

Open `psql` (or pgAdmin) and create the `cloudtask` database:

```sql
CREATE DATABASE cloudtask;
```

### 2. Configure Backend Environment Variables

Copy `backend/.env.example` to `backend/.env`:

```bash
cd backend
cp .env.example .env
```

On Windows PowerShell:

```powershell
cd backend
Copy-Item .env.example .env
```

Generate a cryptographically random `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Edit `backend/.env` and fill in your local PostgreSQL connection string and generated secret:

```env
PORT=3000
HOST=127.0.0.1
NODE_ENV=development
DATABASE_URL=postgresql://postgres:your_postgres_password@localhost:5432/cloudtask
JWT_SECRET=paste_your_generated_hex_secret_here
JWT_EXPIRES_IN=1d
```

Optional documented environment variables (not required for standard local dev or same-origin Nginx deployment):
- `CORS_ORIGIN`: Comma-separated list of extra allowed browser origins (e.g., `http://localhost:5173`).
- `DB_SSL`: Set `'true'` or `'false'` to override automatic SSL detection (SSL automatically enables in `production` for non-localhost hosts like Amazon RDS).

### 3. Install Dependencies & Initialize Database Schema

```bash
# Install backend packages and apply PostgreSQL migrations
cd backend
npm install
npm run db:migrate

# Install frontend packages
cd ../frontend
npm install
```

### 4. Start Backend & Frontend Servers

Open two terminals:

**Terminal 1 — Backend API (`http://127.0.0.1:3000`):**
```bash
cd backend
npm run dev
```

**Terminal 2 — Frontend Dev Server (`http://127.0.0.1:5173`):**
```bash
cd frontend
npm run dev
```

Open `http://127.0.0.1:5173` in your browser. Vite automatically proxies all `/api/*` requests to `http://127.0.0.1:3000`.

---

## Testing & Verification

### Automated Backend Tests

Run the automated REST API test suite:

```bash
cd backend
npm test
```

### Manual Browser Walkthrough
1. Open `http://127.0.0.1:5173/register` and create a user account.
2. Verify automatic redirect to `/dashboard` showing `0` tasks.
3. Click **New Task** and create tasks with different statuses (`Pending`, `In Progress`, `Completed`), priorities (`Low`, `Medium`, `High`), and due dates.
4. Navigate to **My Tasks** (`/tasks`):
   - Search by keyword in title or description.
   - Filter by status and priority.
   - Change task status inline via the dropdown.
   - Edit a task's title, priority, or due date.
   - Delete a task and confirm removal.
5. Sign out, sign back in on `/login`, and verify your tasks remain persisted.
6. Register a second user and confirm they cannot see the first user's tasks.

### Verify Persistence in PostgreSQL

```bash
psql postgresql://postgres:your_postgres_password@localhost:5432/cloudtask -c "SELECT id, name, email, created_at FROM users;"
psql postgresql://postgres:your_postgres_password@localhost:5432/cloudtask -c "SELECT id, user_id, title, status, priority, due_date FROM tasks;"
```

### Example `curl` API Requests

**1. Health Check**
```bash
curl -s http://127.0.0.1:3000/api/health
```

**2. Register User**
```bash
curl -s -X POST http://127.0.0.1:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Harsh","email":"harsh@example.com","password":"StrongPassword123!"}'
```

**3. Login & Capture Token**
```bash
curl -s -X POST http://127.0.0.1:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"harsh@example.com","password":"StrongPassword123!"}'
```

Set your token in your shell (`export TOKEN="eyJ..."` on Linux/macOS or `$env:TOKEN="eyJ..."` in PowerShell):

**4. Get Current User**
```bash
curl -s http://127.0.0.1:3000/api/auth/me \
  -H "Authorization: Bearer $TOKEN"
```

**5. Create a Task**
```bash
curl -s -X POST http://127.0.0.1:3000/api/tasks \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"title":"Deploy to AWS EC2","description":"Configure Nginx and RDS","status":"Pending","priority":"High","due_date":"2026-12-31"}'
```

**6. List & Filter Tasks**
```bash
curl -s "http://127.0.0.1:3000/api/tasks?status=Pending&priority=High&search=AWS" \
  -H "Authorization: Bearer $TOKEN"
```

**7. Update Task Status (`PATCH`) & Full Update (`PUT`)**
```bash
curl -s -X PATCH http://127.0.0.1:3000/api/tasks/1/status \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"status":"In Progress"}'

curl -s -X PUT http://127.0.0.1:3000/api/tasks/1 \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"title":"Deploy CloudTask to AWS","priority":"Medium","status":"Completed"}'
```

**8. Dashboard Stats & Delete Task**
```bash
curl -s http://127.0.0.1:3000/api/dashboard/stats \
  -H "Authorization: Bearer $TOKEN"

curl -s -X DELETE http://127.0.0.1:3000/api/tasks/1 \
  -H "Authorization: Bearer $TOKEN"
```

---

## Production Frontend Build

To generate the optimized static assets served by Nginx:

```bash
cd frontend
npm run build
```

Output is written to `frontend/dist/`.

---

## Deploying to AWS

Follow [deployment/README.md](deployment/README.md) for the complete Ubuntu Server 24.04 EC2, Nginx, systemd, Amazon RDS PostgreSQL, ALB, and Auto Scaling Group deployment walkthrough.
