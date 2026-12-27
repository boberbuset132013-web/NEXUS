'use strict';
/* Браузерные сессии: локальный Chromium как процесс (без Docker-in-Docker).
   Каждая сессия = отдельный BrowserContext в одном процессе Chromium.
   Изоляция процессная, не контейнерная — для продакшена нужен отдельный
   хост на сессию или managed-провайдер (Steel/Browserbase). */
const crypto = require('crypto');
const express = require('express');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const { stmts, now } = require('./db');
const { PLANS } = require('./plans');
const { rateLimit } = require('./ratelimit');
const config = require('./config');

const router = express.Router();
const live = new Map();
let browser = null;

function sha256(s) { return crypto.createHash('sha256').update(s).digest('hex'); }
function ownerOf(req) {
  const u = req.user || null;
  return { user: u, guestId: u ? null : req.guestId };
}
function isOwner(req, s) {
  const { user, guestId } = ownerOf(req);
  return (user && s.userId === user.id) || (!user && s.guestId && s.guestId === guestId);
}
function hasAccess(req, s, id) {
  if (!isOwner(req, s)) return false;
  const tok = (req.cookies || {})['nexus_tok_' + id];
  return Boolean(tok) && sha256(tok) === s.tokenHash;
}
function touch(s) {
  s.lastSeen = now();
  try { stmts.touchBrowserSession.run(s.lastSeen, s.id); } catch (e) {}
}
function viewport(r) {
  const m = /^(\d+)x(\d+)$/.exec(r || '');
  return m ? { width: +m[1], height: +m[2] } : { width: 1280, height: 800 };
}

async function ensureBrowser() {
  if (browser && browser.connected) return browser;
  const exe = await chromium.executablePath();
  browser = await puppeteer.launch({
    executablePath: exe,
    headless: 'new',
    args: [
      ...chromium.args,
      '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
      '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
      '--disable-blink-features=AutomationControlled',
      '--lang=en-US', '--timezone=UTC', '--mute-audio',
      '--no-first-run', '--no-default-browser-check'
    ]
  });
  browser.on('disconnected', () => {
    browser = null;
    for (const [id] of live) destroySession(id, 'браузер упал');
  });
  return browser;
}

router.post('/api/session', rateLimit({
  windowMs: 60000, max: config.sessionRateLimit || 5, keyFn: (r) => r.ip || 'u'
}), async (req, res) => {
  try {
    const { user, guestId } = ownerOf(req);
    const sub = user ? stmts.getSubscription.get(user.id) : null;
    const planKey = sub && sub.status === 'active' && (!sub.expires_at || sub.expires_at > now()) && PLANS[sub.plan] ? sub.plan : 'free';
    const plan = PLANS[planKey];
    const lim = plan.limits;

    const owned = [...live.values()].filter(s => user ? s.userId === user.id : s.guestId === guestId);
    if (owned.length >= lim.maxSessions) {
      return res.status(429).json({ error: `Лимит тарифа ${plan.name}: ${lim.maxSessions} сессий. Завершите текущую.` });
    }

    const id = crypto.randomBytes(16).toString('hex');
    const token = crypto.randomBytes(24).toString('hex');
    const vp = viewport(lim.resolution);

    const b = await ensureBrowser();
    const context = await b.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport({ ...vp, deviceScaleFactor: 1 });
    await page.setUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36');
    await page.goto('https://duckduckgo.com/', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});

    const row = {
      id, token_hash: sha256(token), user_id: user ? user.id : null, guest_id: guestId,
      container_id: 'proc:' + id, network_name: 'paas', ip: '127.0.0.1',
      resolution: lim.resolution, plan: planKey, created_at: now(), last_seen: now()
    };
    try { stmts.insertBrowserSession.run(row); } catch (e) {}

    live.set(id, {
      id, tokenHash: row.token_hash, userId: row.user_id, guestId: row.guest_id,
      context, page, plan: planKey, resolution: lim.resolution,
      createdAt: row.created_at, lastSeen: row.last_seen, busy: false
    });

    res.append('Set-Cookie',
      `nexus_tok_${id}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${lim.sessionMinutes * 60}${config.secureCookies ? '; Secure' : ''}`);
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.json({
      sessionId: id, plan: planKey, durationMin: lim.sessionMinutes,
      provider: 'local', mode: 'screenshot', shellUrl: `/browser.html?sid=${id}`
    });
  } catch (e) {
    console.error('[session-create]', e);
    res.status(500).json({ error: 'Не удалось создать сессию: ' + e.message });
  }
});

router.get('/api/session/:id', (req, res) => {
  const s = live.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Сессия не найдена или завершена' });
  if (!hasAccess(req, s, req.params.id)) return res.status(403).json({ error: 'Это не ваша сессия' });
  touch(s);
  const ttl = PLANS[s.plan].limits.sessionMinutes * 60000;
  res.json({
    sessionId: s.id, plan: s.plan, createdAt: s.createdAt,
    expiresInSec: Math.max(0, Math.round((s.createdAt + ttl - now()) / 1000)),
    url: s.page.url(), mode: 'screenshot'
  });
});

router.get('/api/session/:id/screenshot', async (req, res) => {
  const s = live.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'нет' });
  if (!hasAccess(req, s, req.params.id)) return res.status(403).json({ error: 'не ваша' });
  if (s.busy) return res.status(204).end();
  s.busy = true;
  touch(s);
  try {
    const buf = await s.page.screenshot({ type: 'jpeg', quality: +(req.query.q || 50), optimizeForSpeed: true });
    const vp = s.page.viewport();
    res.json({ image: buf.toString('base64'), url: s.page.url(), w: vp.width, h: vp.height });
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally { s.busy = false; }
});

router.post('/api/session/:id/input', async (req, res) => {
  const s = live.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'нет' });
  if (!hasAccess(req, s, req.params.id)) return res.status(403).json({ error: 'не ваша' });
  touch(s);
  const a = req.body || {}, p = s.page;
  try {
    if (a.action === 'click') await p.mouse.click(+a.x||0,+a.y||0,{button: a.button==='right'?'right':'left'});
    else if (a.action === 'wheel') await p.mouse.wheel({deltaX:+a.delta_x||0,deltaY:+a.delta_y||0});
    else if (a.action === 'type') await p.keyboard.type(String(a.text||'').slice(0,2000),{delay:6});
    else if (a.action === 'key') {
      const m=[]; if(a.ctrl)m.push('Control'); if(a.shift)m.push('Shift');
      if(a.alt)m.push('Alt'); if(a.meta)m.push('Meta');
      for(const x of m) await p.keyboard.down(x);
      await p.keyboard.press(String(a.key||'Enter'));
      for(const x of m.reverse()) await p.keyboard.up(x);
    }
    else if (a.action === 'navigate') {
      let u=String(a.url||'').trim();
      if(u){ if(!/^https?:\/\//i.test(u)) u='https://'+u; await p.goto(u,{waitUntil:'domcontentloaded',timeout:45000}); }
    }
    else if (a.action === 'back') await p.goBack({waitUntil:'domcontentloaded'}).catch(()=>{});
    else if (a.action === 'forward') await p.goForward({waitUntil:'domcontentloaded'}).catch(()=>{});
    else if (a.action === 'reload') await p.reload({waitUntil:'domcontentloaded'}).catch(()=>{});
    else return res.status(400).json({ error: 'unknown' });
    res.json({ ok: true, url: p.url() });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/api/session/:id/heartbeat', (req, res) => {
  const s = live.get(req.params.id);
  if (!s) return res.status(404).json({ ok: false });
  if (!hasAccess(req, s, req.params.id)) return res.status(403).json({ ok: false });
  touch(s);
  res.json({ ok: true });
});

async function destroySession(id, reason) {
  const s = live.get(id);
  if (!s) return;
  live.delete(id);
  try { stmts.deleteBrowserSession.run(id); } catch (e) {}
  try { await s.context.close(); } catch (e) {}
  console.log('[session]', id, 'closed', reason||'');
}

router.delete('/api/session/:id', async (req, res) => {
  const s = live.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'нет' });
  if (!hasAccess(req, s, req.params.id)) return res.status(403).json({ error: 'не ваша' });
  await destroySession(s.id, 'owner');
  res.append('Set-Cookie', `nexus_tok_${s.id}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
  res.json({ ok: true });
});

function startJanitor() {
  setInterval(() => {
    for (const [id, s] of live) {
      const l = PLANS[s.plan].limits;
      if (now() - s.createdAt >= l.sessionMinutes * 60000) destroySession(id, 'TTL');
      else if (now() - s.lastSeen >= (l.idleMinutes || 30) * 60000) destroySession(id, 'idle');
    }
  }, 30000).unref();
}

async function reconcile() {
  try { stmts.listAllBrowserSessions.all().forEach(r => { try { stmts.deleteBrowserSession.run(r.id); } catch (e) {} }); } catch (e) {}
}

module.exports = { router, live, destroySession, startJanitor, reconcile, attachWebSocket() {} };
