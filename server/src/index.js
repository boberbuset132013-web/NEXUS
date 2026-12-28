'use strict';
/*
 * NEXUS Server — точка входа (прототип с аккаунтами и тарифами).
 * Компоненты:
 *   config.js    — окружение
 *   db.js        — SQLite (пользователи, подписки, покупки, сессии)
 *   auth.js      — OAuth Google/GitHub, сессии аккаунтов, /api/me
 *   billing.js   — подписки (платёжный провайдер пока не подключён)
 *   sessions.js  — браузерные сессии Docker + HTTP/WS прокси KasmVNC
 *   plans.js     — тарифы Free/Pro/Pro+
 *
 * Запуск НЕ на Cloudflare Workers: нужен Node.js + Docker (Worker не умеет
 * поднимать контейнеры и держать WebSocket-прокси до Docker). Честная схема:
 *   Cloudflare (DNS + Tunnel, бесплатно) -> этот сервер на вашей машине/VPS.
 */
const path = require('path');
const http = require('http');
const express = require('express');
const config = require('./config');
const auth = require('./auth');
const billing = require('./billing');
const sessions = require('./sessions');
const { PLANS, PLAN_KEYS } = require('./plans');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // за Cloudflare Tunnel реальный IP в X-Forwarded-For
app.use(express.json());

// --- Базовые заголовки безопасности (страницы NEXUS; /s/ добавляет своё) ---
app.use((req, res, next) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
  res.setHeader('x-frame-options', 'SAMEORIGIN');
  next();
});

// --- лог ---
app.use((req, res, next) => {
  res.on('finish', () => {
    if (req.path.startsWith('/api') || req.path.startsWith('/auth')) {
      console.log(new Date().toISOString(), req.method, req.path, res.statusCode);
    }
  });
  next();
});

// --- идентичность на всех маршрутах ---
app.use(auth.attachIdentity);

// --- статика ---
app.use(express.static(path.join(__dirname, '..', 'public'), { index: 'index.html' }));

// --- API и маршруты ---
app.get('/api/health', (req, res) => {
  res.json({ ok: true, browserSessions: sessions.live.size, uptimeSec: Math.round(process.uptime()) });
});
app.get('/api/plans', (req, res) => {
  res.json({
    plans: PLAN_KEYS.map((k) => ({
      key: PLANS[k].key, name: PLANS[k].name, priceRub: PLANS[k].priceRub,
      features: PLANS[k].features, adFree: PLANS[k].adFree, limits: PLANS[k].limits,
    })),
    billingDemo: config.demoPurchases,
  });
});

app.use(auth.router);   // /auth/*, /api/me
app.use(billing);       // /api/billing/*
app.use(sessions.router); // /api/session*, /s/:id/*

// --- 404 для API ---
app.use('/api', (req, res) => res.status(404).json({ error: 'Маршрут не найден' }));

// --- http-сервер + WebSocket-прокси ---
const server = http.createServer(app);
sessions.attachWebSocket(server);

// --- запуск ---
(async () => {
  await sessions.reconcile();
  sessions.startJanitor();
  server.listen(config.port, config.bindHost, () => {
    console.log(`NEXUS server: http://0.0.0.0:${config.port}`);
    console.log(`образ браузера: ${config.browserImage}, сеть: ${config.networkName}`);
    console.log(`OAuth: google=${Boolean(config.googleClientId)} github=${Boolean(config.githubClientId)}, демо-покупки: ${config.demoPurchases}`);
  });
})();
