'use strict';
/*
 * NEXUS — браузерные сессии: создание, доступ, завершение + HTTP/WS прокси.
 *
 * Владение и изоляция:
 *  - сессия привязана к user_id (авторизованный) ИЛИ guest_id (гость);
 *  - доступ к /s/:id/* и /websockify разрешён только владельцу (по серверной
 *    сессии/cookie гостя + токену сессии, хеш которого хранится в БД);
 *  - сервер при перезапуске восстанавливает сессии из SQLite и подхватывает
 *    живые контейнеры (reconcile), мёртвые — удаляет из БД.
 */
const crypto = require('crypto');
const http = require('http');
const net = require('net');
const express = require('express');
const Docker = require('dockerode');
const { WebSocketServer, WebSocket } = require('ws');
const config = require('./config');
const { stmts, now } = require('./db');
const { PLANS } = require('./plans');
const { rateLimit } = require('./ratelimit');

const docker = new Docker();
const router = express.Router();
// Живые сессии: id -> { tokenHash, userId, guestId, containerId, ip, resolution, plan, createdAt, lastSeen }
const live = new Map();

function sha256(s) {
  return crypto.createHash('sha256').update(s).digest('hex');
}
function touch(s) {
  s.lastSeen = now();
  stmts.touchBrowserSession.run(s.lastSeen, liveId(s));
}
function liveId(s) {
  for (const [id, v] of live) if (v === s) return id;
  return null;
}

// --- утилиты ожидания ---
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
          return reject(new Error(`Таймаут: порт ${port} (${ip}) не открылся за ${timeoutMs / 1000} с. Смотрите: docker logs nexus-<id>`));
        }
        setTimeout(attempt, 700);
      }
    };
    attempt();
  });
}

async function waitForContainerIp(container, networkName, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const info = await container.inspect();
    const nets = info.NetworkSettings && info.NetworkSettings.Networks;
    const net = nets && nets[networkName];
    if (net && net.IPAddress) return net.IPAddress;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Таймаут: контейнер не получил IP в сети ${networkName}`);
}

// Отдельная Docker bridge-сеть для каждой сессии. К ней подключаются
// только сервер и соответствующий браузерный контейнер.
async function attachServerToNetwork(network) {
  const server = docker.getContainer(config.serverContainerName);
  const serverInfo = await server.inspect();
  const netInfo = await network.inspect();
  if (netInfo.Containers && netInfo.Containers[serverInfo.Id]) return serverInfo.Id;
  await network.connect({ Container: serverInfo.Id });
  return serverInfo.Id;
}

async function removeSessionNetwork(networkName) {
  if (!networkName || networkName === config.networkName) return;
  try {
    const network = docker.getNetwork(networkName);
    const server = docker.getContainer(config.serverContainerName);
    const info = await server.inspect().catch(() => null);
    if (info) await network.disconnect({ Container: info.Id, Force: true }).catch(() => {});
    await network.remove().catch(() => {});
  } catch { /* сеть уже удалена */ }
}

// --- создание сессии (гость и Free — одинаковые лимиты; план берём у юзера) ---
router.post('/api/session', rateLimit({
  windowMs: 60 * 1000,
  max: config.sessionRateLimit,
  keyFn: (req) => req.ip || 'unknown',
}), async (req, res) => {
  const user = req.user || null;
  const guestId = user ? null : req.guestId;
  const ownerKey = user ? `user:${user.id}` : `guest:${guestId}`;

  const sub = user ? stmts.getSubscription.get(user.id) : null;
  const planKey = sub && sub.status === 'active' && (!sub.expires_at || sub.expires_at > now()) && PLANS[sub.plan] ? sub.plan : 'free';
  const plan = PLANS[planKey];
  const lim = plan.limits;

  // лимит одновременных сессий владельца
  const owned = [...live.values()].filter((s) =>
    (user && s.userId === user.id) || (!user && s.guestId === guestId));
  if (owned.length >= lim.maxSessions) {
    return res.status(429).json({
      error: `Лимит тарифа ${plan.name}: не более ${lim.maxSessions} одновременной(-ых) сессии(-й). Завершите текущую.`,
    });
  }

  const id = crypto.randomBytes(16).toString('hex');
  const token = crypto.randomBytes(24).toString('hex');
  let container;
  const sessionNetworkName = `${config.sessionNetworkPrefix}${id}`;
  try {
    const sessionNetwork = await docker.createNetwork({
      Name: sessionNetworkName,
      Driver: 'bridge',
      CheckDuplicate: true,
      Labels: { 'nexus.session': id, 'nexus.owner': ownerKey },
    });
    await attachServerToNetwork(sessionNetwork);

    container = await docker.createContainer({
      Image: config.browserImage,
      name: `nexus-${id}`,
      Env: [`RESOLUTION=${lim.resolution}`, `BROWSER_AUDIO_ENABLED=${config.browserAudioEnabled}`],
      Labels: {
        'nexus.session': id,
        'nexus.owner': ownerKey,
        'nexus.plan': planKey,
      },
      HostConfig: {
        Memory: config.browserMemoryMb * 1024 * 1024,
        NanoCpus: Math.round(config.browserCpus * 1e9),
        ShmSize: config.browserShmMb * 1024 * 1024,
        AutoRemove: true,
        NetworkMode: sessionNetworkName,
        SecurityOpt: ['no-new-privileges:true'],
        PidsLimit: config.browserPidsLimit,
        Init: true,
      },
    });
    await container.start();
    const ip = await waitForContainerIp(container, sessionNetworkName, 20000);
    await waitForPort(ip, config.vncHttpPort, config.startTimeoutMs);

    const row = {
      id, token_hash: sha256(token), user_id: user ? user.id : null, guest_id: guestId,
      container_id: container.id, network_name: sessionNetworkName, ip, resolution: lim.resolution, plan: planKey,
      created_at: now(), last_seen: now(),
    };
    stmts.insertBrowserSession.run(row);
    live.set(id, {
      tokenHash: row.token_hash, userId: row.user_id, guestId: row.guest_id,
      containerId: container.id, networkName: sessionNetworkName, ip, resolution: lim.resolution, plan: planKey,
      createdAt: row.created_at, lastSeen: row.last_seen,
    });
    // Секрет доступа не попадает в URL, историю браузера или JavaScript.
    // Клиент получает только HttpOnly-cookie, ограниченную путём этой сессии.
    res.append('Set-Cookie',
      `nexus_tok_${id}=${token}; Path=/s/${id}; HttpOnly; SameSite=Strict; Max-Age=${lim.sessionMinutes * 60}${config.secureCookies ? '; Secure' : ''}`);
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.json({
      sessionId: id,
      plan: planKey,
      durationMin: lim.sessionMinutes,
      shellUrl: `/browser.html?sid=${id}`,
      vncUrl: `/s/${id}/vnc.html?autoconnect=true&resize=scale&path=/s/${id}/websockify`,
    });
  } catch (e) {
    if (container) {
      try { await container.stop({ t: 3 }); } catch { /* уже остановлен */ }
      try { await container.remove({ v: true, force: true }); } catch { /* AutoRemove */ }
    }
    await removeSessionNetwork(sessionNetworkName);
    res.status(500).json({ error: `Не удалось создать сессию: ${e.message}` });
  }
});

// --- статус своей сессии ---
router.get('/api/session/:id', (req, res) => {
  const s = live.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Сессия не найдена или завершена' });
  if (!isOwner(req, s)) return res.status(403).json({ error: 'Это не ваша сессия' });
  const plan = PLANS[s.plan];
  const ttlMs = plan.limits.sessionMinutes * 60 * 1000;
  res.json({
    sessionId: req.params.id,
    plan: s.plan,
    createdAt: s.createdAt,
    expiresInSec: Math.max(0, Math.round((s.createdAt + ttlMs - now()) / 1000)),
  });
});

router.delete('/api/session/:id', async (req, res) => {
  const s = live.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Сессия не найдена' });
  if (!isOwner(req, s)) return res.status(403).json({ error: 'Это не ваша сессия' });
  await destroySession(req.params.id, 'запрос владельца');
  res.append('Set-Cookie', `nexus_tok_${req.params.id}=; Path=/s/${req.params.id}; HttpOnly; SameSite=Strict; Max-Age=0${config.secureCookies ? '; Secure' : ''}`);
  res.json({ ok: true });
});

// --- доступ: владелец + токен ---
// Важно: WebSocket-upgrade НЕ проходит через Express-middleware, поэтому
// идентичность (юзер/гость) определяем здесь самостоятельно по cookie.
function parseCookiesRaw(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > -1) { const k = part.slice(0, i).trim(); const v = part.slice(i + 1).trim(); try { out[k] = decodeURIComponent(v); } catch { out[k] = ''; } }
  }
  return out;
}
function resolveOwner(req) {
  if (req.user !== undefined || req.guestId !== undefined) {
    return { user: req.user || null, guestId: req.user ? null : req.guestId };
  }
  const c = parseCookiesRaw(req);
  let user = null;
  if (c.nexus_auth) {
    const row = stmts.findAuthSession.get(sha256(c.nexus_auth), now());
    if (row) user = stmts.findUserById.get(row.user_id) || null;
  }
  return { user, guestId: user ? null : c.nexus_guest || null };
}
function isOwner(req, s) {
  const { user, guestId } = resolveOwner(req);
  return (user && s.userId === user.id) || (!user && s.guestId && s.guestId === guestId);
}
function hasAccess(req, s, id) {
  if (!isOwner(req, s)) return false;
  const cookies = parseCookiesRaw(req);
  return Boolean(cookies[`nexus_tok_${id}`]) && sha256(cookies[`nexus_tok_${id}`]) === s.tokenHash;
}
// --- HTTP-прокси до веб-клиента KasmVNC в контейнере ---
router.get('/s/:id', (req, res) => {
  const s = live.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Сессия не найдена' });
  if (!hasAccess(req, s, req.params.id)) return res.status(403).json({ error: 'Доступ запрещён' });
  res.redirect(`/s/${req.params.id}/vnc.html?autoconnect=true&resize=scale`);
});

router.use('/s/:id', (req, res) => {
  const id = req.params.id;
  const s = live.get(id);
  if (!s) return res.status(404).json({ error: 'Сессия не найдена или завершена' });
  touch(s);
  if (!hasAccess(req, s, id)) {
    return res.status(403).json({ error: 'Доступ запрещён: чужая сессия или неверный токен' });
  }

  const isVncPage = req.path.split('?')[0] === '/vnc.html';
  const upstream = http.request({
    host: s.ip,
    port: config.vncHttpPort,
    path: req.url,
    method: req.method,
    headers: (() => {
      const headers = { ...req.headers };
      // Не передаём браузерному контейнеру cookies и credentials NEXUS.
      for (const name of [
        'cookie', 'authorization', 'proxy-authorization',
        'host', 'connection', 'upgrade', 'proxy-connection',
        'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto',
      ]) delete headers[name];
      headers.host = `${s.ip}:${config.vncHttpPort}`;
      return headers;
    })(),
  }, (up) => {
    res.status(up.statusCode);
    for (const [k, v] of Object.entries(up.headers)) {
      if (['connection', 'transfer-encoding', 'keep-alive', 'set-cookie'].includes(k.toLowerCase())) continue;
      res.setHeader(k, v);
    }
    // Разрешаем обрамление своей же страницей browser.html (та же origin)
    res.setHeader('x-frame-options', 'SAMEORIGIN');
    if (isVncPage) res.setHeader('referrer-policy', 'no-referrer');
    up.pipe(res);
  });
  upstream.on('error', (e) => {
    if (!res.headersSent) res.status(502).json({ error: `Контейнер сессии недоступен: ${e.message}` });
    else res.destroy();
  });
  req.pipe(upstream);
});

// --- WebSocket-прокси ---
const wss = new WebSocketServer({ noServer: true });

function attachWebSocket(server) {
  server.on('upgrade', (req, socket, head) => {
    const m = req.url.match(/^\/s\/([a-f0-9]{32})\/websockify/);
    if (!m) return socket.destroy();
    const id = m[1];
    const s = live.get(id);
    if (!s || !hasAccess(req, s, id)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      return socket.destroy();
    }
    touch(s);

    wss.handleUpgrade(req, socket, head, (client) => {
      const upstream = new WebSocket(`ws://${s.ip}:${config.vncHttpPort}/websockify`);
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
}

// --- завершение и TTL ---
async function destroySession(id, reason) {
  const s = live.get(id);
  if (!s) return;
  live.delete(id);
  stmts.deleteBrowserSession.run(id);
  try {
    await docker.getContainer(s.containerId).stop({ t: 5 });
  } catch { /* контейнер уже удалён (AutoRemove) */ }
  await removeSessionNetwork(s.networkName);
}

function startJanitor() {
  // TTL по тарифу: максимальная длительность сессии
  setInterval(() => {
    for (const [id, s] of live) {
      const limits = PLANS[s.plan].limits;
      const ttlMs = limits.sessionMinutes * 60 * 1000;
      const idleMs = (limits.idleMinutes || 30) * 60 * 1000;
      if (now() - s.createdAt >= ttlMs) destroySession(id, `TTL (${s.plan})`);
      else if (now() - s.lastSeen >= idleMs) destroySession(id, `idle timeout (${s.plan})`);
    }
  }, 30000).unref();
}

// --- reconcile при старте: подхватить живые контейнеры из SQLite ---
async function reconcile() {
  const rows = stmts.listAllBrowserSessions.all();
  for (const row of rows) {
    try {
      // Старые версии использовали общую сеть. Закрываем такие сессии.
      if (!row.network_name || row.network_name === config.networkName) {
        try { await docker.getContainer(row.container_id).stop({ t: 3 }); } catch {}
        stmts.deleteBrowserSession.run(row.id);
        continue;
      }
      const network = docker.getNetwork(row.network_name);
      await attachServerToNetwork(network);
      await docker.getContainer(row.container_id).inspect();
      live.set(row.id, {
        tokenHash: row.token_hash, userId: row.user_id, guestId: row.guest_id,
        containerId: row.container_id, networkName: row.network_name,
        ip: row.ip, resolution: row.resolution, plan: row.plan,
        createdAt: row.created_at, lastSeen: row.last_seen,
      });
    } catch {
      try { await docker.getContainer(row.container_id).stop({ t: 3 }); } catch {}
      stmts.deleteBrowserSession.run(row.id);
      await removeSessionNetwork(row.network_name);
    }
  }
  // Неизвестные контейнеры NEXUS завершаем и удаляем их отдельные сети.
  try {
    const list = await docker.listContainers({ all: false, filters: { label: ['nexus.session'] } });
    const known = new Set(stmts.listAllBrowserSessions.all().map((r) => r.container_id));
    for (const c of list) {
      if (!known.has(c.Id)) {
        await docker.getContainer(c.Id).stop({ t: 3 }).catch(() => {});
        const labels = c.Labels || {};
        if (labels['nexus.session']) {
          await removeSessionNetwork(`${config.sessionNetworkPrefix}${labels['nexus.session']}`);
        }
      }
    }
    // Удаляем сети с меткой NEXUS, для которых больше нет записи в БД.
    const networks = await docker.listNetworks({ filters: { label: ['nexus.session'] } });
    const knownNetworks = new Set(stmts.listAllBrowserSessions.all().map((r) => r.network_name).filter(Boolean));
    for (const n of networks) {
      if (!knownNetworks.has(n.Name)) {
        const sessionId = (n.Labels || {})['nexus.session'];
        await removeSessionNetwork(n.Name || `${config.sessionNetworkPrefix}${sessionId}`);
      }
    }
  } catch { /* Docker недоступен */ }
}

module.exports = { router, attachWebSocket, startJanitor, reconcile, live, destroySession };
