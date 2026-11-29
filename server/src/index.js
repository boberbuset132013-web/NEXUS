'use strict';
/*
 * NEXUS Server — прототип.
 * 1) Принимает запрос на создание сессии и поднимает Docker-контейнер
 *    с Chromium + KasmVNC (образ nexus-browser).
 * 2) Проксирует HTTP (веб-клиент KasmVNC) и WebSocket (/websockify)
 *    до контейнера. Контейнер живёт внутри docker-сети и снаружи недоступен.
 * 3) Уничтожает сессию по TTL простоя.
 *
 * Безопасность — уровень прототипа: одноразовый токен в URL -> cookie;
 * это НЕ production-аутентификация (см. README, раз «Известные ограничения»).
 */
const path = require('path');
const net = require('net');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const Docker = require('dockerode');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = parseInt(process.env.PORT || '8080', 10);
const BROWSER_IMAGE = process.env.BROWSER_IMAGE || 'nexus-browser:latest';
const NETWORK_NAME = process.env.NETWORK_NAME || 'nexus-net';
const SESSION_TTL_MS = parseInt(process.env.SESSION_TTL_MIN || '30', 10) * 60 * 1000;
const MAX_SESSIONS = parseInt(process.env.MAX_SESSIONS || '10', 10);
const START_TIMEOUT_MS = 120000;
const VNC_HTTP_PORT = 8080; // Nginx unifies KasmVNC HTTP (6901) and WebSocket (5901)

const docker = new Docker();
const sessions = new Map(); // id -> { token, containerId, ip, createdAt, lastSeen }

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

function log(...args) {
  console.log(new Date().toISOString(), ...args);
}
function touch(s) {
  s.lastSeen = Date.now();
}
function cookieName(id) {
  return `nexus_tok_${id}`;
}
function sessionUrl(req, id) {
  const proto = req.headers['x-forwarded-proto'] || 'http';
  return `${proto}://${req.headers.host}/s/${id}/vnc.html` +
    `?autoconnect=true&resize=scale&path=/s/${id}/websockify`;
}

async function waitForContainerIp(container, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const info = await container.inspect();
    const ip = info.NetworkSettings && info.NetworkSettings.Networks
      ? info.NetworkSettings.Networks[NETWORK_NAME].IPAddress
      : null;
    if (ip) return ip;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Таймаут: контейнер не получил IP в сети ${NETWORK_NAME}`);
}

function waitForPort(ip, port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const sock = new net.Socket();
      sock.setTimeout(1500);
      sock.once('connect', () => { sock.end(); resolve(); });
      sock.once('error', retry);
      sock.once('timeout', () => { sock.destroy(); retry(); });
      sock.connect(port, ip);
      function retry() {
        sock.destroy();
        if (Date.now() > deadline) {
          return reject(new Error(
            `Таймаут: порт ${port} на ${ip} не открылся за ${timeoutMs / 1000} с. ` +
            'Смотрите логи контейнера: docker logs nexus-<id>'));
        }
        setTimeout(attempt, 700);
      }
    };
    attempt();
  });
}

async function destroySession(id, reason) {
  const s = sessions.get(id);
  if (!s) return;
  sessions.delete(id);
  try {
    const container = docker.getContainer(s.containerId);
    await container.stop({ t: 5 });
    log(`сессия ${id} удалена (${reason})`);
  } catch (e) {
    log(`не удалось остановить контейнер сессии ${id}: ${e.message}`);
  }
}

// --- API ---
app.get('/api/health', (req, res) => {
  res.json({ ok: true, sessions: sessions.size, image: BROWSER_IMAGE });
});

app.post('/api/session', async (req, res) => {
  if (sessions.size >= MAX_SESSIONS) {
    return res.status(503).json({ error: `Лимит сессий (${MAX_SESSIONS}). Подождите, пока освободятся.` });
  }
  const id = crypto.randomBytes(6).toString('hex');
  const token = crypto.randomBytes(24).toString('hex');
  log(`создание сессии ${id} из образа ${BROWSER_IMAGE}`);
  let container;
  try {
    container = await docker.createContainer({
      Image: BROWSER_IMAGE,
      name: `nexus-${id}`,
      Env: [`RESOLUTION=${(req.body && req.body.resolution) || '1280x800'}`],
      Labels: { 'nexus.session': id },
      HostConfig: {
        Memory: 2 * 1024 * 1024 * 1024,
        NanoCpus: 2 * 1000000000,
        AutoRemove: true,
        NetworkMode: NETWORK_NAME,
      },
    });
    await container.start();
    const ip = await waitForContainerIp(container, 20000);
    await waitForPort(ip, VNC_HTTP_PORT, START_TIMEOUT_MS);
    sessions.set(id, {
      token,
      containerId: container.id,
      ip,
      createdAt: Date.now(),
      lastSeen: Date.now(),
    });
    log(`сессия ${id} готова, контейнер ${container.id.slice(0, 12)} @ ${ip}`);
    res.json({
      sessionId: id,
      url: sessionUrl(req, id),
      expiresInSec: Math.round(SESSION_TTL_MS / 1000),
    });
  } catch (e) {
    log(`ОШИБКА создания сессии ${id}: ${e.message}`);
    if (container) {
      container.stop({ t: 3 }).then(() => container.remove({ v: true })).catch(() => {});
    }
    res.status(500).json({ error: `Не удалось создать сессию: ${e.message}` });
  }
});

app.get('/api/session/:id', (req, res) => {
  const s = sessions.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Сессия не найдена или истекла' });
  res.json({
    sessionId: req.params.id,
    createdAt: s.createdAt,
    lastSeen: s.lastSeen,
    expiresInSec: Math.max(0, Math.round((s.lastSeen + SESSION_TTL_MS - Date.now()) / 1000)),
  });
});

app.delete('/api/session/:id', async (req, res) => {
  if (!sessions.has(req.params.id)) return res.status(404).json({ error: 'Сессия не найдена' });
  await destroySession(req.params.id, 'запрос пользователя');
  res.json({ ok: true });
});

// --- HTTP-прокси до веб-клиента KasmVNC внутри контейнера ---
function hasValidAuth(req, s, id) {
  const cookies = req.headers.cookie || '';
  if (cookies.includes(`${cookieName(id)}=${s.token}`)) return true;
  const token = new URL(req.url, 'http://localhost').searchParams.get('token');
  return token === s.token;
}

function proxyToContainer(req, res, id) {
  const s = sessions.get(id);
  if (!s) return res.status(404).json({ error: 'Сессия не найдена или истекла' });
  touch(s);
  if (!hasValidAuth(req, s, id)) {
    return res.status(403).json({ error: 'Недействительный или отсутствующий токен сессии' });
  }

  const upstreamPath = req.url;
  const options = {
    host: s.ip,
    port: VNC_HTTP_PORT,
    path: upstreamPath,
    method: req.method,
    headers: { ...req.headers, host: `${s.ip}:${VNC_HTTP_PORT}` },
  };
  // При первом заходе (?token=...) ставим cookie, дальше — только cookie
  const isVncPage = upstreamPath.split('?')[0] === '/vnc.html';

  const upstream = http.request(options, (up) => {
    res.status(up.statusCode);
    for (const [k, v] of Object.entries(up.headers)) {
      if (['connection', 'transfer-encoding', 'keep-alive'].includes(k.toLowerCase())) continue;
      res.setHeader(k, v);
    }
    if (isVncPage) {
      res.setHeader('set-cookie',
        `${cookieName(id)}=${s.token}; Path=/s/${id}; HttpOnly; SameSite=Lax`);
    }
    up.pipe(res);
  });
  upstream.on('error', (e) => {
    if (!res.headersSent) res.status(502).json({ error: `Контейнер сессии недоступен: ${e.message}` });
    else res.destroy();
  });
  req.pipe(upstream);
}

app.get('/s/:id', (req, res) => {
  const s = sessions.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Сессия не найдена или истекла' });
  const token = new URL(req.url, 'http://localhost').searchParams.get('token');
  const sep = token ? `?token=${token}&` : '?';
  res.redirect(`/s/${req.params.id}/vnc.html${sep}autoconnect=true&resize=scale`);
});
app.use('/s/:id', (req, res) => proxyToContainer(req, res, req.params.id));

// --- WebSocket-прокси (/websockify) ---
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const m = req.url.match(/^\/s\/([a-f0-9]{12})\/websockify/);
  if (!m) return socket.destroy();
  const id = m[1];
  const s = sessions.get(id);
  if (!s) return socket.destroy();
  if (!hasValidAuth(req, s, id)) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    return socket.destroy();
  }
  touch(s);

  wss.handleUpgrade(req, socket, head, (client) => {
    const upstream = new WebSocket(`ws://${s.ip}:${VNC_HTTP_PORT}/websockify`);
    upstream.on('open', () => {
      client.on('message', (data, isBinary) => {
        touch(s);
        if (upstream.readyState === WebSocket.OPEN) upstream.send(data, { binary: isBinary });
      });
      upstream.on('message', (data, isBinary) => {
        if (client.readyState === WebSocket.OPEN) client.send(data, { binary: isBinary });
      });
      client.on('error', () => upstream.close());
      upstream.on('error', () => client.close());
      client.on('close', () => upstream.close());
      upstream.on('close', () => client.close());
    });
    upstream.on('error', () => client.close());
  });
});

// --- TTL-очистка сессий ---
setInterval(() => {
  const now = Date.now();
  for (const [id, s] of sessions) {
    if (now - s.lastSeen > SESSION_TTL_MS) {
      log(`TTL сессии ${id} истёк`);
      destroySession(id, 'TTL');
    }
  }
}, 60000);

server.listen(PORT, () => {
  log(`NEXUS server: http://0.0.0.0:${PORT}`);
  log(`образ браузера: ${BROWSER_IMAGE}, сеть: ${NETWORK_NAME}, TTL: ${SESSION_TTL_MS / 60000} мин`);
});
