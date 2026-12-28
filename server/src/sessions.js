'use strict';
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
let launching = null;

function sha256(s) { return crypto.createHash('sha256').update(s).digest('hex'); }

async function ensureBrowser() {
  if (browser && browser.connected) return browser;
  if (launching) return launching;
  launching = (async () => {
    const exe = process.env.CHROME_PATH || await chromium.executablePath();
    browser = await puppeteer.launch({
      executablePath: exe,
      headless: 'new',
      args: [
        ...chromium.args,
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--mute-audio',
        '--lang=en-US',
        '--timezone=UTC'
      ],
      protocolTimeout: 60000
    });
    browser.on('disconnected', () => {
      browser = null;
      for (const [id] of live) destroySession(id, 'браузер упал');
    });
    return browser;
  })();
  return launching;
}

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

router.post('/api/session', rateLimit({
  windowMs: 60000, max: 5, keyFn: (r) => r.ip || 'u'
}), async (req, res) => {
  try {
    const { user, guestId } = ownerOf(req);
    const sub = user ? stmts.getSubscription.get(user.id) : null;
    const planKey = sub && sub.status === 'active' ? sub.plan : 'free';
    const plan = PLANS[planKey];
    const lim = plan.limits;

    const owned = [...live.values()].filter(s => user ? s.userId === user.id : s.guestId === guestId);
    if (owned.length >= lim.maxSessions) {
      return res.status(429).json({ error: `Лимит: ${lim.maxSessions} сессий.` });
    }

    const id = crypto.randomBytes(16).toString('hex');
    const token = crypto.randomBytes(24).toString('hex');

    const b = await ensureBrowser();
    const context = await b.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto('https://duckduckgo.com/', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});

    const row = {
      id, token_hash: sha256(token), user_id: user ? user.id : null, guest_id: guestId,
      container_id: 'local:' + id, network_name: 'paas', ip: '127.0.0.1',
      resolution: lim.resolution, plan: planKey, created_at: now(), last_seen: now()
    };
    try { stmts.insertBrowserSession.run(row); } catch (e) {}

    live.set(id, {
      id, tokenHash: row.token_hash, userId: row.user_id, guestId: row.guest_id,
      context, page, plan: planKey, createdAt: row.created_at, lastSeen: row.last_seen
    });

    res.append('Set-Cookie',
      `nexus_tok_${id}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${lim.sessionMinutes * 60}`);
    res.json({ sessionId: id, shellUrl: `/browser.html?sid=${id}` });
  } catch (e) {
    console.error('[session-create]', e);
    res.status(500).json({ error: e.message });
  }
});

router.get('/api/session/:id', (req, res) => {
  const s = live.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'нет' });
  if (!hasAccess(req, s, req.params.id)) return res.status(403).json({ error: 'не ваша' });
  touch(s);
  const ttl = PLANS[s.plan].limits.sessionMinutes * 60000;
  res.json({
    sessionId: s.id, plan: s.plan,
    expiresInSec: Math.max(0, Math.round((s.createdAt + ttl - now()) / 1000)),
    url: s.page.url()
  });
});

router.get('/api/session/:id/screenshot', async (req, res) => {
  const s = live.get(req.params.id);
  if (!s || !hasAccess(req, s, req.params.id)) return res.status(404).json({ error: 'нет' });
  touch(s);
  try {
    const buf = await s.page.screenshot({ type: 'jpeg', quality: 50 });
    res.json({ image: buf.toString('base64'), url: s.page.url() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/api/session/:id/input', async (req, res) => {
  const s = live.get(req.params.id);
  if (!s || !hasAccess(req, s, req.params.id)) return res.status(404).json({ error: 'нет' });
  touch(s);
  const a = req.body, p = s.page;
  try {
    if (a.action === 'click') await p.mouse.click(+a.x, +a.y);
    else if (a.action === 'type') await p.keyboard.type(a.text);
    else if (a.action === 'key') await p.keyboard.press(a.key);
    else if (a.action === 'navigate') await p.goto(a.url);
    res.json({ ok: true, url: p.url() });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete('/api/session/:id', async (req, res) => {
  const s = live.get(req.params.id);
  if (!s || !hasAccess(req, s, req.params.id)) return res.status(404).json({ error: 'нет' });
  live.delete(s.id);
  try { stmts.deleteBrowserSession.run(s.id); } catch (e) {}
  try { await s.context.close(); } catch (e) {}
  res.json({ ok: true });
});

async function destroySession(id, reason) {
  const s = live.get(id);
  if (!s) return;
  live.delete(id);
  try { stmts.deleteBrowserSession.run(id); } catch (e) {}
  try { await s.context.close(); } catch (e) {}
}

function startJanitor() {
  setInterval(() => {
    for (const [id, s] of live) {
      const l = PLANS[s.plan].limits;
      if (now() - s.createdAt >= l.sessionMinutes * 60000) destroySession(id, 'TTL');
      else if (now() - s.lastSeen >= 30 * 60000) destroySession(id, 'idle');
    }
  }, 30000).unref();
}

module.exports = { router, live, destroySession, startJanitor };
