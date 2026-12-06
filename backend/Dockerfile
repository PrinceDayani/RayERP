# Backend Dockerfile for RayERP
FROM node:22-alpine AS base

# Production dependencies only
FROM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Compile TypeScript
FROM base AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# Env vars are validated when the container starts, not at build time
RUN SKIP_ENV_VALIDATION=true npm run build

# Production image
FROM base AS runner
WORKDIR /app

# su-exec drops from root to the app user once the storage volume is prepared
RUN apk add --no-cache su-exec \
  && addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 rayerp

COPY --from=builder --chown=rayerp:nodejs /app/dist ./dist
COPY --from=builder --chown=rayerp:nodejs /app/package*.json /app/validate-env.js ./
COPY --from=builder --chown=rayerp:nodejs /app/public ./public
COPY --from=builder --chown=rayerp:nodejs /app/scripts ./scripts
COPY --from=deps --chown=rayerp:nodejs /app/node_modules ./node_modules

# Both upload roots (/app/uploads, /app/public/uploads) live on one persistent
# volume mounted at /app/storage (Railway allows one volume per service)
RUN rm -rf /app/public/uploads \
  && ln -s /app/storage/uploads /app/uploads \
  && ln -s /app/storage/public-uploads /app/public/uploads

ENV NODE_ENV=production
ENV PORT=5000

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=3s --start-period=60s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" > /dev/null || exit 1

# Volumes mount as root: create and own the upload dirs, then run node as rayerp (exec keeps node as PID 1 for SIGTERM)
CMD ["sh", "-c", "mkdir -p /app/storage/uploads /app/storage/public-uploads && chown rayerp:nodejs /app/storage /app/storage/uploads /app/storage/public-uploads && exec su-exec rayerp:nodejs sh -c 'node validate-env.js && exec node dist/server.js'"]
