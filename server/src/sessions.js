'use strict';
const crypto = require('crypto');
const express = require('express');
const { stmts, now } = require('./db');
const { PLANS } = require('./plans');
const { rateLimit } = require('./ratelimit');
const config = require('./config');
const local = require('./providers/local-chromium');
const { steel, browserbase } = require('./providers/hosted');

const router = express.Router();
const live = new Map();
const ORDER = (process.env.SESSION_PROVIDER || 'auto').toLowerCase();

function sha256(s) { return crypto.createHash('sha256').update(s).digest('hex'); }

function chain() {
  const hosted = [steel, browserbase].filter((p) => p.available());
  const mine = [{ ...local, key: 'local', mode: 'screenshot', available: () => true }];
  if (ORDER === 'local') return [...mine, ...hosted];
  if (ORDER === 'hosted') return [...hosted, ...mine];
  return [...hosted, ...mine];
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
function touch(s) { s.lastSeen = now(); try { stmts.touchBrowserSession.run(s.lastSeen, s.id); } catch (e) {} }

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

    const providers = chain();
    if (!providers.length) {
      return res.status(503).json({ error: 'Нет доступного браузерного узла.' });
    }

    const id = crypto.randomBytes(16).toString('hex');
    const token = crypto.randomBytes(24).toString('hex');
    const errors = [];

    for (const p of providers) {
      const used = [...live.values()].filter(s => s.provider === p.key).length;
      if (p.capacity && used >= p.capacity()) { errors.push(p.key + ': слоты заняты'); continue; }
      try {
        let made;
        if (p.mode === 'live') {
          made = await p.create({ minutes: lim.sessionMinutes, resolution: lim.resolution });
        } else {
          const handle = await local.createSession(lim.resolution);
          made = { handle, provider: 'local', mode: 'screenshot' };
        }

        const row = {
          id, token_hash: sha256(token), user_id: user ? user.id : null, guest_id: guestId,
          container_id: p.key + ':' + (made.remoteId || id),
          network_name: 'paas', ip: '127.0.0.1',
          resolution: lim.resolution, plan: planKey, created_at: now(), last_seen: now()
        };
        try { stmts.insertBrowserSession.run(row); } catch (e) {}

        live.set(id, {
          id, tokenHash: row.token_hash, userId: row.user_id, guestId: row.guest_id,
          provider: p.key, mode: p.mode || 'screenshot', handle: made.handle || null,
          remoteId: made.remoteId || null, viewerUrl: made.viewerUrl || null,
          plan: planKey, resolution: lim.resolution,
          createdAt: row.created_at, lastSeen: row.last_seen, busy: false
        });

        res.append('Set-Cookie',
          `nexus_tok_${id}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${lim.sessionMinutes * 60}${config.secureCookies ? '; Secure' : ''}`);
        res.setHeader('Referrer-Policy', 'no-referrer');
        return res.json({
          sessionId: id, plan: planKey, durationMin: lim.sessionMinutes,
          provider: p.key, mode: p.mode || 'screenshot', shellUrl: `/browser.html?sid=${id}`
        });
      } catch (e) {
        errors.push(p.key + ': ' + e.message);
        if (!e.quota && p.mode === 'live') continue;
      }
    }

    res.status(503).json({ error: 'Не удалось создать сессию. ' + errors.join(' · ') });
  } catch (e) {
    console.error('[session-create]', e);
    res.status(500).json({ error: 'Не удалось создать сессию: ' + e.message });
  }
});

router.get('/api/session/:id', (req, res) => {
  const s = live.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'нет' });
  if (!hasAccess(req, s, req.params.id)) return res.status(403).json({ error: 'не ваша' });
  touch(s);
  const ttl = PLANS[s.plan].limits.sessionMinutes * 60000;
  const payload = {
    sessionId: s.id, plan: s.plan, mode: s.mode, provider: s.provider,
    createdAt: s.createdAt, resolution: s.resolution,
    expiresInSec: Math.max(0, Math.round((s.createdAt + ttl - now()) / 1000))
  };
  if (s.mode === 'live') payload.viewerUrl = s.viewerUrl;
  else if (s.handle && s.handle.page) payload.url = s.handle.page.url();
  res.json(payload);
});

router.get('/api/session/:id/screenshot', async (req, res) => {
  const s = live.get(req.params.id);
  if (!s || !hasAccess(req, s, req.params.id)) return res.status(404).json({ error: 'нет' });
  if (s.mode !== 'screenshot') return res.status(409).json({ error: 'live mode' });
  if (s.busy) return res.status(204).end();
  s.busy = true;
  try {
    const quality = Math.max(20, Math.min(85, Number(req.query.q) || 50));
    const buf = await s.handle.page.screenshot({ type: 'jpeg', quality, optimizeForSpeed: true });
    const vp = s.handle.page.viewport();
    res.json({ image: buf.toString('base64'), url: s.handle.page.url(), w: vp.width, h: vp.height });
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally { s.busy = false; }
});

router.post('/api/session/:id/input', async (req, res) => {
  const s = live.get(req.params.id);
  if (!s || !hasAccess(req, s, req.params.id)) return res.status(404).json({ error: 'нет' });
  if (s.mode !== 'screenshot') return res.status(409).json({ error: 'live mode' });
  touch(s);
  try {
    const url = await local.sendInput(s.handle, req.body);
    res.json({ ok: true, url });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/api/session/:id/heartbeat', (req, res) => {
  const s = live.get(req.params.id);
  if (!s || !hasAccess(req, s, req.params.id)) return res.status(404).json({ ok: false });
  if (req.body && req.body.active) touch(s);
  res.json({ ok: true });
});

async function destroySession(id, reason) {
  const s = live.get(id);
  if (!s) return;
  live.delete(id);
  try { stmts.deleteBrowserSession.run(id); } catch (e) {}
  if (s.mode === 'live') {
    const p = s.provider === 'steel' ? steel : browserbase;
    await p.destroy(s.remoteId);
  } else if (s.handle) {
    try { await s.handle.context.close(); } catch (e) {}
  }
  console.log('[session]', id, 'closed', reason || '');
}

router.delete('/api/session/:id', async (req, res) => {
  const s = live.get(req.params.id);
  if (!s || !hasAccess(req, s, req.params.id)) return res.status(404).json({ error: 'нет' });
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
  const rows = stmts.listAllBrowserSessions.all();
  for (const row of rows) {
    const [provider, remoteId] = String(row.container_id || '').split(':');
    if (provider === 'steel' && remoteId) await steel.destroy(remoteId);
    if (provider === 'browserbase' && remoteId) await browserbase.destroy(remoteId);
    try { stmts.deleteBrowserSession.run(row.id); } catch (e) {}
  }
}

module.exports = { router, live, destroySession, startJanitor, reconcile, attachWebSocket() {} };
