#!/usr/bin/env bash
set -euo pipefail

# Safe production deployment script for Zyra on a Docker host:
# 1. Validates required Neon database environment variables.
# 2. Builds the migrator & production application images.
# 3. Applies pending Prisma migrations ONCE via `prisma migrate deploy`
#    against DATABASE_URL_UNPOOLED before starting or replacing `zyra`.
# 4. Starts/replaces the `zyra` container and verifies `/api/health`.

ENV_FILE="${ENV_FILE:-.env}"

if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL must be set (pooled Neon connection string)." >&2
  exit 1
fi

if [[ -z "${DATABASE_URL_UNPOOLED:-}" ]]; then
  echo "ERROR: DATABASE_URL_UNPOOLED must be set (direct Neon connection string for Prisma migrations)." >&2
  exit 1
fi

echo "[1/4] Building Docker images (migrator + runner)..."
docker compose --profile migrate build migrate
docker compose build zyra

echo "[2/4] Applying pending Prisma migrations via one-off migrator..."
docker compose --profile migrate run --rm migrate

echo "[3/4] Starting updated Zyra application container..."
docker compose up -d --remove-orphans zyra

echo "[4/4] Waiting for /api/health to report healthy..."
PORT_NUM="${PORT:-3000}"
for attempt in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${PORT_NUM}/api/health" >/dev/null 2>&1; then
    echo "Zyra deployed cleanly and /api/health is healthy."
    exit 0
  fi
  sleep 2
done

echo "ERROR: Zyra failed health check after deployment. Inspect logs with: docker compose logs zyra" >&2
exit 1
