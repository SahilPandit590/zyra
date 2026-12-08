# syntax=docker/dockerfile:1

# ==============================================================================
# Base Node.js 24 LTS (Debian slim for glibc + OpenSSL + Argon2 compatibility)
# ==============================================================================
FROM node:24-bookworm-slim AS base

ENV NEXT_TELEMETRY_DISABLED=1

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

# ==============================================================================
# Stage 1: Reproducible dependencies installation
# ==============================================================================
FROM base AS deps
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

# ==============================================================================
# Stage 1b: Dedicated one-off database migration & seed target
# ==============================================================================
FROM deps AS migrator
WORKDIR /app

COPY prisma ./prisma
RUN npx prisma generate

# Non-root execution for safe one-off `prisma migrate deploy`
RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid 1001 --no-create-home nextjs \
  && chown -R nextjs:nodejs /app

USER nextjs
CMD ["npx", "prisma", "migrate", "deploy"]

# ==============================================================================
# Stage 2: Production Next.js build (standalone output)
# ==============================================================================
FROM deps AS builder
WORKDIR /app

COPY package.json package-lock.json next.config.ts tsconfig.json ./
COPY scripts/prepare-standalone.mjs ./scripts/prepare-standalone.mjs
COPY prisma ./prisma
COPY public ./public
COPY src ./src

# Build-time public URL baked into prerendered routes & Open Graph metadata
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
ENV NODE_ENV=production

RUN npx prisma generate \
  && npm run build \
  && rm -f .next/standalone/.env .next/standalone/.env.*

# ==============================================================================
# Stage 3: Minimal non-root production runtime image
# ==============================================================================
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid 1001 --no-create-home nextjs

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || '3000') + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "server.js"]
