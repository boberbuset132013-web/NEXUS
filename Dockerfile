# Hugging Face Spaces deployment (single-container local Chromium mode).
# This intentionally does not require Docker-in-Docker or /var/run/docker.sock.
FROM node:22-bookworm-slim

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
       fonts-liberation fonts-noto-core fonts-noto-cjk fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/*

COPY server/package.json ./package.json
RUN npm install --omit=dev --no-audit --no-fund \
    && apt-get purge -y python3 make g++ \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/*

COPY server/src ./src
COPY server/public ./public

# Spaces routes HTTP traffic to 7860. Mount persistent storage at /data
# in Space settings if account/SQLite data must survive restarts.
ENV NODE_ENV=production \
    PORT=7860 \
    HOST=0.0.0.0 \
    SESSION_PROVIDER=local \
    DB_PATH=/data/nexus.db \
    SECURE_COOKIES=true

RUN mkdir -p /data
EXPOSE 7860
CMD ["node", "src/index.js"]
