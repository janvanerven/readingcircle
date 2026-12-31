# Stage 1: Build
FROM node:22-alpine AS builder

WORKDIR /app

# Copy package files
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/

# Install dependencies. No install scripts: bcrypt and better-sqlite3 ship musl prebuilds, but npm
# would still run node-gyp for better-sqlite3 (needs Python), and the build itself needs no scripts.
RUN npm ci --ignore-scripts

# Copy source code
COPY shared/ shared/
COPY server/ server/
COPY client/ client/

# Build shared, server, client
RUN npm run build -w shared && \
    npm run build -w server && \
    npm run build -w client

# Stage 2: Production
FROM node:22-alpine

WORKDIR /app

# Copy package files
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/

# Install production dependencies only, then fail the build if a native module has no usable binary
RUN npm ci --omit=dev --ignore-scripts && \
    node -e "new (require('better-sqlite3'))(':memory:').close(); require('bcrypt').hashSync('x', 4)"

# Copy built artifacts
COPY --from=builder /app/shared/dist shared/dist
COPY --from=builder /app/server/dist server/dist
COPY --from=builder /app/server/seed server/seed
COPY --from=builder /app/client/dist client/dist

# "docker exec <container> backup-code" prints a code for the Technical Admin page
COPY server/bin/backup-code /usr/local/bin/backup-code
RUN chmod 755 /usr/local/bin/backup-code

# Create non-root user and data directory
RUN apk add --no-cache su-exec && \
    addgroup -S appgroup && adduser -S appuser -G appgroup && \
    mkdir -p /app/data && chown -R appuser:appgroup /app/data

ENV NODE_ENV=production
ENV DATABASE_PATH=/app/data/readingcircle.db
ENV PORT=3000

EXPOSE 3000

VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:${PORT:-3000}/ || exit 1

# Fix permissions on mounted volumes, then drop to non-root
CMD chown -R appuser:appgroup /app/data && exec su-exec appuser node server/dist/index.js
