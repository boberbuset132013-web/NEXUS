'use strict';
/*
 * NEXUS — конфигурация. Все секреты только через переменные окружения (.env),
 * в коде их быть не должно. См. .env.example и README.
 */

const env = process.env;

function bool(v, dflt) {
  if (v === undefined || v === '') return dflt;
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
}

function boundedNumber(value, fallback, min, max) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

module.exports = {
  port: parseInt(env.PORT || '8080', 10),
  // В Docker слушаем только основной интерфейс, не интерфейсы приватных сетей сессий.
  bindHost: env.BIND_HOST || '0.0.0.0',
  serverContainerName: env.SERVER_CONTAINER_NAME || 'nexus-server',
  baseUrl: (env.BASE_URL || `http://localhost:${env.PORT || 8080}`).replace(/\/$/, ''),

  // Docker / сессии браузера
  browserImage: env.BROWSER_IMAGE || 'nexus-browser:latest',
  networkName: env.NETWORK_NAME || 'nexus-net',
  sessionNetworkPrefix: env.SESSION_NETWORK_PREFIX || 'nexus-session-',
  startTimeoutMs: 120000,
  vncHttpPort: 6901,

  // Верхние лимиты контейнера браузера (не фактическое потребление).
  browserMemoryMb: boundedNumber(env.BROWSER_MEMORY_MB, 1024, 512, 8192),
  browserCpus: boundedNumber(env.BROWSER_CPUS, 1, 0.25, 8),
  browserPidsLimit: Math.round(boundedNumber(env.BROWSER_PIDS_LIMIT, 256, 128, 2048)),
  browserShmMb: Math.round(boundedNumber(env.BROWSER_SHM_MB, 256, 64, 1024)),
  browserAudioEnabled: bool(env.BROWSER_AUDIO_ENABLED, false),

  // База данных (SQLite, файл в volume — см. docker-compose)
  dbPath: env.DB_PATH || '/app/data/nexus.db',

  // Безопасность cookies: за Cloudflare Tunnel ставить true
  secureCookies: env.NODE_ENV === 'production' || bool(env.SECURE_COOKIES, false),

  // OAuth (Google Cloud Console, GitHub OAuth Apps — бесплатно)
  googleClientId: env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: env.GOOGLE_CLIENT_SECRET || '',
  githubClientId: env.GITHUB_CLIENT_ID || '',
  githubClientSecret: env.GITHUB_CLIENT_SECRET || '',
  authSessionDays: parseInt(env.AUTH_SESSION_DAYS || '30', 10),

  // Биллинг: реальной оплаты нет. Локальный демо-режим только для разработки;
  // в production принудительно выключен.
  // Демо-покупки выключены по умолчанию и принудительно запрещены в production.
  demoPurchases: bool(env.DEMO_PURCHASES, false) && env.NODE_ENV !== 'production',

  // Реклама: пока только собственные заглушки-места (house ads), внешняя
  // рекламная сеть не подключена — ноль зависимостей и ноль бюджета.
  adsEnabled: bool(env.ADS_ENABLED, true),

  // Лимиты создания сессий (защита от перебора)
  sessionRateLimit: parseInt(env.SESSION_RATE_LIMIT || '10', 10), // в минуту с одного IP
};
