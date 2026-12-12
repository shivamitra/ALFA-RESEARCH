# ==============================================================================
# ALFA RESEARCH — Google Cloud Run Production Express API Container
# Multi-stage Node 22 Alpine image. Uses native Cloud Run ADC (zero key files).
# Excludes legacy firebase-applet-config.json via .dockerignore.
#
# L-1 PRE-BUILD DIGEST PINNING ACTION:
# Pin `node:22-alpine` to a verified immutable `@sha256:...` digest retrieved
# via `docker buildx imagetools inspect node:22-alpine` in your Docker-enabled
# build / Cloud Build pipeline before production image promotion.
#
# M-4 INITIAL CLOUD RUN DEPLOYMENT RECOMMENDATION:
# Deploy initial bootstrap & validation revisions with `--max-instances=1`.
# Note: in-memory rate limiters are per-instance and reset on container restart;
# add Cloud Armor or a shared Memorystore Redis store before scaling >1 instance.
# ==============================================================================

# Stage 1: Build standalone ESM server bundle with esbuild
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps --no-audit --no-fund

COPY tsconfig.json server.ts ./
COPY src ./src

RUN npx esbuild server.ts \
  --bundle \
  --platform=node \
  --target=node22 \
  --format=esm \
  --packages=external \
  --outfile=dist-server/server.mjs

# Stage 2: Minimal non-root production runtime (backend-only dependencies — M-5)
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080
ENV API_ONLY_MODE=true
ENV REQUIRE_PROXY_SECRET=true

COPY docker/runtime/package.json docker/runtime/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
  && npm cache clean --force

# L-1: Copy immutable server bundle owned by root:root with read-only permissions for `node`
COPY --from=builder --chown=root:root /app/dist-server ./dist-server
RUN chmod 555 /app/dist-server \
  && chmod 444 /app/dist-server/server.mjs

USER node
EXPOSE 8080

CMD ["node", "dist-server/server.mjs"]
