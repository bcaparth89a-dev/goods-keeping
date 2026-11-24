# ==========================================
# Goods Keeping Admin Portal - Next.js 15 Standalone Dockerfile
# Node.js 22 LTS on Alpine Linux
# ==========================================

# Stage 1: Base image
FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat wget
WORKDIR /app

# Stage 2: Install dependencies
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# Stage 3: Build Next.js with standalone output
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
COPY --from=shared-help . ./src/shared
COPY --from=branding . ./branding-assets
ENV GK_BRANDING_DIR=/app/branding-assets

# Build-time environment variable for client-side API requests
ARG NEXT_PUBLIC_API_URL=http://localhost:5001/api
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1

RUN npm run build

# Stage 4: Production runner
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV NEXT_TELEMETRY_DISABLED=1

WORKDIR /app

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

# Keep branding available to the asset route at runtime
ENV GK_BRANDING_DIR=/app/branding-assets
COPY --from=branding . ./branding-assets

# Copy public static files
COPY --from=builder /app/public ./public

# Set correct permissions for prerender cache
RUN mkdir .next && chown nextjs:nodejs .next

# Automatically leverage output traces to reduce image size
# https://nextjs.org/docs/advanced-features/output-file-tracing
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000 || exit 1

CMD ["node", "server.js"]

