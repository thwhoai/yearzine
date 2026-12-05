# syntax=docker/dockerfile:1

# Yearzine production image for Cloud Run:
# Next.js standalone server on PORT=8080 + headless Chromium (Playwright)
# for 300-DPI full-bleed print PDF export + system sans/serif/mono fonts.

FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Install all dependencies (browser download happens in the runner stage).
FROM base AS deps
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci

# Build the standalone Next.js server.
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# Production runner.
FROM base AS runner
ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=8080 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

# System fonts: Liberation (sans/serif/mono metric-compatible with
# Arial/Times/Courier) and DejaVu for coverage. Chromium embeds whichever
# fonts a spread uses into the exported PDF.
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
     fonts-liberation \
     fonts-dejavu-core \
     ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Production node_modules give us Playwright, sharp, and exifr; install
# Chromium plus its OS-level shared library dependencies into /ms-playwright.
COPY package.json package-lock.json ./
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
RUN npm ci --omit=dev \
  && npx playwright install --with-deps chromium \
  && npm cache clean --force

# Standalone server output; its traced node_modules overlay the full set
# above (same versions) without conflict.
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

EXPOSE 8080
CMD ["node", "server.js"]
