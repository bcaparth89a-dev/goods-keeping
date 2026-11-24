# ==========================================
# Goods Keeping Backend - Fastify + Prisma Dockerfile
# Node.js 22 LTS on Alpine Linux
# ==========================================

# Stage 1: Base image with system dependencies
FROM node:22-alpine AS base
RUN apk add --no-cache openssl libc6-compat curl
WORKDIR /app

# Stage 2: Install dependencies
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# Stage 3: Build application and generate Prisma Client
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY prisma ./prisma
RUN npx prisma generate
COPY src ./src
RUN npm run build

# Stage 4: Production runtime
FROM base AS runner
RUN apk add --no-cache chromium font-noto font-noto-devanagari font-noto-gujarati
ENV INVOICE_CHROMIUM_NO_SANDBOX=1
ENV NODE_ENV=production
ENV PORT=5000
ENV HOST=0.0.0.0

WORKDIR /app

# Create persistent storage directories
RUN mkdir -p /app/storage /app/backups && \
    addgroup -g 1001 -S nodejs && \
    adduser -S goodskeeping -u 1001 -G nodejs && \
    chown -R goodskeeping:nodejs /app/storage /app/backups

# Copy built application and generated Prisma client
COPY --from=builder --chown=goodskeeping:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=goodskeeping:nodejs /app/dist ./dist
COPY --from=builder --chown=goodskeeping:nodejs /app/src ./src
COPY --from=builder --chown=goodskeeping:nodejs /app/prisma ./prisma
COPY --from=builder --chown=goodskeeping:nodejs /app/package.json ./package.json
COPY --chown=goodskeeping:nodejs scripts/prepare-database.mjs ./scripts/prepare-database.mjs

COPY --from=branding --chown=goodskeeping:nodejs . ./branding-assets
ENV GK_BRANDING_DIR=/app/branding-assets

USER goodskeeping

EXPOSE 5000

HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -f http://localhost:5000/api/health || exit 1

CMD ["sh", "-c", "node scripts/prepare-database.mjs && exec node dist/server.js"]

