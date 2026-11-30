FROM node:20-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json* ./
# better-sqlite3 ставится из пребилд-бинарника; если пребилд недоступен,
# python3/make/g++ нужны для сборки из исходников
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && npm install --omit=dev \
    && apt-get purge -y python3 make g++ \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/*
COPY src ./src
COPY public ./public
RUN mkdir -p /app/data
EXPOSE 8080
CMD ["node", "src/index.js"]
