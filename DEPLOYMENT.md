# Deploying Zyra with Docker & Neon PostgreSQL

This guide covers building, migrating, deploying, securing, updating, and backing up **Zyra** in production on a standard Linux VPS or Docker-compatible container platform using an external **Neon PostgreSQL** database.

---

## 1. Architecture Summary

- **Application runtime**: Next.js 16.5.1 (App Router, `output: "standalone"`), Node.js 24 LTS (`node:24-bookworm-slim`), running `node server.js` bound to `0.0.0.0:3000` as non-root user `nextjs` (`UID 1001`).
- **Database**: External **Neon PostgreSQL** (`prisma@6.19.3`):
  - Application traffic uses pooled `DATABASE_URL` (`-pooler` Neon endpoint).
  - Prisma migrations use unpooled direct `DATABASE_URL_UNPOOLED` (`directUrl` in `prisma/schema.prisma`).
  - There is **no local Postgres container** in `compose.yaml`.
- **Sessions & security**: Opaque 256-bit tokens hashed with SHA-256 stored in Neon PostgreSQL (`Session` table), Argon2id password hashing (`@node-rs/argon2`), `HttpOnly; SameSite=Lax` cookies with automatic HTTPS awareness (`X-Forwarded-Proto: https` or `APP_URL=https://...`), and same-origin CSRF checks.
- **Transactional email**: Optional at boot, required for onboarding invites & password resets via Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`).

---

## 2. Prerequisites

1. A Linux server (e.g., Ubuntu 24.04 LTS / Debian 12) with **Docker Engine** and the **Docker Compose plugin** (`docker compose version`).
2. An external **Neon PostgreSQL** project (`DATABASE_URL` pooled + `DATABASE_URL_UNPOOLED` direct).
3. A **Resend** API key and verified sending domain/address if onboarding invitations and password resets are needed.
4. A registered domain pointing (`A`/`AAAA`) to your VPS plus a reverse proxy (**Caddy** or **Nginx**) for HTTPS termination.

---

## 3. Initial Setup

### 3.1 Clone the repository

```bash
git clone <your-repo-url> zyra
cd zyra
```

### 3.2 Configure environment variables

Create `.env` on the host from `.env.example` (never commit `.env` or copy it into the Docker image):

```bash
cp .env.example .env
chmod 600 .env
```

Edit `.env` and populate your real production values:
- `DATABASE_URL`: Neon pooled connection string (`-pooler...sslmode=require`)
- `DATABASE_URL_UNPOOLED`: Neon unpooled direct connection string
- `NEXT_PUBLIC_SITE_URL`: Public HTTPS origin (e.g., `https://zyra.yourdomain.com`) — **needed both at build time and runtime**
- `APP_URL`: Same public HTTPS origin (`https://zyra.yourdomain.com`)
- `SESSION_COOKIE_SECURE`: `"true"` behind HTTPS (or leave empty to auto-detect from `X-Forwarded-Proto` / `APP_URL`)
- `RESEND_API_KEY` & `EMAIL_FROM`: Resend credentials and verified sender (e.g. `Zyra Workforce <noreply@yourdomain.com>`; production rejects `@resend.dev` test senders and never prefix keys with `NEXT_PUBLIC_`)

### 3.3 Build the Docker image

Pass `NEXT_PUBLIC_SITE_URL` as a build argument so static Open Graph and canonical tags on `/` bake the public domain:

```bash
docker build \
  --build-arg NEXT_PUBLIC_SITE_URL="https://zyra.yourdomain.com" \
  -t zyra:latest .
```

Or build both targets (`migrator` and `runner`) using Docker Compose:

```bash
docker compose --profile migrate build migrate
docker compose build zyra
```

### 3.4 Apply database migrations (Separate Step Before Starting App)

Always apply schema migrations via a **one-off migration run** using `prisma migrate deploy` against `DATABASE_URL_UNPOOLED` before sending traffic to new containers. Never run `prisma migrate dev` or `prisma db push` in production, and never run migrations automatically inside every app container startup when scaling multiple replicas.

```bash
docker compose --profile migrate run --rm migrate
```

If this is a brand-new Neon database with zero admin accounts yet, seed the initial protected `ADMIN` account once using `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, and `SEED_ADMIN_PASSWORD`:

```bash
docker compose --profile migrate run --rm \
  -e SEED_ADMIN_NAME="System Administrator" \
  -e SEED_ADMIN_EMAIL="admin@yourdomain.com" \
  -e SEED_ADMIN_PASSWORD="ReplaceWithStrongPassword!123" \
  migrate npx tsx prisma/seed.ts
```

### 3.5 Start the application

```bash
docker compose up -d zyra
```

(Steps 3.3–3.5 can also be executed together on Linux via `./scripts/deploy-migrate.sh`.)

### 3.6 Check health and inspect logs

```bash
docker compose ps
curl -i http://127.0.0.1:3000/api/health
docker compose logs -f --tail=100 zyra
```

Expected healthy response (`HTTP 200`):

```json
{
  "ok": true,
  "status": "healthy",
  "database": "connected",
  "timestamp": "2026-12-08T18:00:00.000Z"
}
```

If Neon is unreachable, `/api/health` returns `HTTP 503` without exposing connection strings or credentials.

---

## 4. Updating Zyra

1. **Pull the latest code**:
   ```bash
   git pull origin main
   ```
2. **Tag the previous image locally before replacing (enables fast rollback)**:
   ```bash
   docker tag zyra:latest zyra:previous || true
   ```
3. **Build the new image**:
   ```bash
   docker compose --profile migrate build migrate
   docker compose build zyra
   ```
4. **Apply pending migrations before replacing the app container**:
   ```bash
   docker compose --profile migrate run --rm migrate
   ```
5. **Replace the running container cleanly**:
   ```bash
   docker compose up -d zyra
   ```
6. **Verify health**:
   ```bash
   curl -fsS http://127.0.0.1:3000/api/health
   ```

### Rollback Strategy

- **Application rollback** (when code issues occur without incompatible schema changes):
  ```bash
  docker tag zyra:previous zyra:latest
  docker compose up -d zyra
  ```
- **Database warning**: Prisma SQL migrations are **forward-only** and are not automatically reversible. Before running destructive or irreversible schema changes, create a **Neon snapshot / branch checkpoint** first. **Never** run `prisma migrate reset`, drop tables, or delete the production Neon database to resolve a failed migration; instead use Neon restore/branching or inspect `_prisma_migrations` with `prisma migrate resolve`.

---

## 5. HTTPS Reverse Proxy Configuration

Do **not** expose Next.js directly on port 80/443 without TLS in production. Terminate HTTPS in Caddy or Nginx and bind Zyra to loopback (`127.0.0.1:3000`) in `compose.yaml` (`ports: ["127.0.0.1:3000:3000"]`) or firewall port `3000` externally.

### Option A: Caddy (Automatic Let's Encrypt HTTPS)

`/etc/caddy/Caddyfile`:

```caddyfile
zyra.yourdomain.com {
    reverse_proxy 127.0.0.1:3000
}
```

Caddy automatically forwards `X-Forwarded-Proto: https` and `X-Forwarded-Host`, which Zyra's `shouldUseSecureCookies()` and CSRF `assertSameOrigin()` inspect natively.

### Option B: Nginx + Certbot

```nginx
server {
    listen 443 ssl http2;
    server_name zyra.yourdomain.com;

    ssl_certificate     /etc/letsencrypt/live/zyra.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/zyra.yourdomain.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

Ensure `.env` sets:
```env
NEXT_PUBLIC_SITE_URL="https://zyra.yourdomain.com"
APP_URL="https://zyra.yourdomain.com"
SESSION_COOKIE_SECURE="true"
```

---

## 6. Backups & Disaster Recovery

- **Neon PostgreSQL backups**: Zyra does **not** store data inside Docker volumes—Docker volumes cannot back up an external Neon database. Rely on **Neon Instant Restore / Point-in-Time Recovery (PITR)** and take explicit **Neon snapshots** before major schema migrations (`neonctl` / Neon Console).
- **Environment variable backup**: Store `.env` secrets (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `RESEND_API_KEY`) securely in your password manager or cloud secrets vault (e.g., 1Password, AWS Secrets Manager, Doppler, or GitHub Actions encrypted secrets for CI/CD). Never store credentials in workflow YAML files or Dockerfiles.
- **Image registry**: Push tagged release images (`zyra:vX.Y.Z`) to a private registry (e.g., GHCR) if deploying to multiple hosts or rolling back cleanly across releases.

---

## 7. Security Checklist

- Runtime container runs as non-root user `nextjs` (`UID 1001`).
- `.dockerignore` blocks `.env`, `.env.*`, `.git`, tests, and local logs from Docker build context.
- `compose.yaml` drops all Linux capabilities (`cap_drop: [ALL]`), disables privilege escalation (`no-new-privileges:true`), uses no `privileged` mode, and mounts no Docker socket.
- `node server.js` runs directly as PID 1 in exec-form `CMD` so `SIGTERM` triggers clean connection draining within `stop_grace_period: 30s`.

---

## 8. Deploying on Render

Zyra includes [render.yaml](./render.yaml) (`runtime: docker`, `healthCheckPath: /api/health`) for Render Web Services.

### Required Environment Variables in Render Dashboard

Configure these in **Render → Service → Environment** (never commit secrets to Git):

| Variable | Example / Notes | Secret? |
| --- | --- | --- |
| `NODE_ENV` | `production` | No |
| `PORT` | `3000` | No |
| `HOSTNAME` | `0.0.0.0` | No |
| `SESSION_COOKIE_SECURE` | `true` (Render terminates TLS via `X-Forwarded-Proto: https`) | No |
| `APP_URL` | `https://your-frontend.onrender.com` (never `localhost`; if split services, set to the frontend URL) | No |
| `NEXT_PUBLIC_SITE_URL` | `https://your-frontend.onrender.com` (available during Docker build + runtime) | No |
| `DATABASE_URL` | Neon **pooled** connection string (`-pooler...sslmode=require`) | **Yes** |
| `DATABASE_URL_UNPOOLED` | Neon **direct** connection string (used by Prisma `directUrl` for migrations) | **Yes** |
| `RESEND_API_KEY` | Resend API key (`re_...`) scoped to sending emails | **Yes** |
| `EMAIL_FROM` | `Zyra Workforce <noreply@yourdomain.com>` (verified Resend custom domain; `@resend.dev` is rejected in production) | No |
| `ORG_TIMEZONE` | `UTC` (or your IANA timezone) | No |

### Applying Migrations on Render

Before switching live traffic to a release with schema changes, run a one-off Render Shell / deploy job using `DATABASE_URL_UNPOOLED`:

```bash
npx prisma migrate deploy
```

---

## 9. Manual Resend Domain Setup

Because `onboarding@resend.dev` is restricted to testing emails to your own Resend account email (and is blocked in Zyra production mode), complete these steps before going live:

1. Open [Resend Domains](https://resend.com/domains) and click **Add Domain** (e.g., `mail.yourdomain.com` or `yourdomain.com`).
2. Add the DNS records shown by Resend (**SPF**, **DKIM**, and optional **DMARC**) in your DNS provider (Cloudflare, Route 53, Namecheap, etc.).
3. Wait until Resend shows **Verified** for the domain.
4. Create a **Sending access** API key in Resend restricted to your verified domain and save it as `RESEND_API_KEY` in Render / `.env`.
5. Set `EMAIL_FROM="Zyra Workforce <noreply@yourdomain.com>"` (using your verified domain) and ensure `RESEND_SANDBOX_TO` is unset.
6. Verify external delivery by submitting `/forgot-password` for a real external inbox.
