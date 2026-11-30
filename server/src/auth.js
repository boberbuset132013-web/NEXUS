'use strict';
/*
 * NEXUS — аккаунты и авторизация (Google, GitHub) через OAuth 2.0.
 * Реализовано вручную на fetch (Node 20+) без внешних passport-зависимостей.
 *
 * Схема: cookie nexus_auth (httpOnly, SameSite=Lax, Secure при SECURE_COOKIES=true)
 * -> sha256-хеш в таблице auth_sessions -> users. Никаких секретов в коде.
 * Гостям выдаётся cookie nexus_guest — гость и Free имеют одинаковые лимиты.
 */
const crypto = require('crypto');
const express = require('express');
const config = require('./config');
const { stmts, now } = require('./db');
const { PLANS, planFor } = require('./plans');

const AUTH_COOKIE = 'nexus_auth';
const GUEST_COOKIE = 'nexus_guest';

// --- cookies ---
function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > -1) { const k = part.slice(0, i).trim(); const v = part.slice(i + 1).trim(); try { out[k] = decodeURIComponent(v); } catch { out[k] = ''; } }
  }
  return out;
}

function cookieOpts(maxAgeMs) {
  return [
    `Path=/`,
    `HttpOnly`,
    `SameSite=Lax`,
    config.secureCookies ? 'Secure' : '',
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
  ].filter(Boolean).join('; ');
}

function sha256(s) {
  return crypto.createHash('sha256').update(s).digest('hex');
}

// --- middleware: прикрепляет req.user / req.guestId ---
function attachIdentity(req, res, next) {
  const cookies = parseCookies(req);
  const authToken = cookies[AUTH_COOKIE];
  if (authToken) {
    const row = stmts.findAuthSession.get(sha256(authToken), now());
    if (row) {
      req.user = stmts.findUserById.get(row.user_id) || null;
      if (req.user) {
        res.setHeader('set-cookie', `${AUTH_COOKIE}=${authToken}; ${cookieOpts(config.authSessionDays * 86400e3)}`);
      }
    }
  }
  if (!req.user) {
    let guestId = cookies[GUEST_COOKIE];
    if (!guestId || !/^[a-f0-9]{32}$/.test(guestId)) {
      guestId = crypto.randomBytes(16).toString('hex');
      res.setHeader('set-cookie', `${GUEST_COOKIE}=${guestId}; ${cookieOpts(365 * 86400e3)}`);
    }
    req.guestId = guestId;
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Требуется вход. Войдите через Google или GitHub.' });
  }
  next();
}

// --- состояние подписки пользователя ---
function subscriptionOf(userId) {
  const sub = stmts.getSubscription.get(userId) || null;
  if (sub && sub.status === 'active' && sub.expires_at && sub.expires_at <= now()) {
    stmts.upsertSubscription.run({
      user_id: userId, plan: 'free', status: 'expired',
      started_at: sub.started_at, expires_at: sub.expires_at,
    });
    return { ...sub, plan: 'free', status: 'expired' };
  }
  return sub;
}

function publicUser(user) {
  if (!user) return null;
  const sub = subscriptionOf(user.id);
  const planKey = sub && sub.status === 'active' && PLANS[sub.plan] ? sub.plan : 'free';
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatar: user.avatar,
    provider: user.provider,
    plan: planKey,
    planName: PLANS[planKey].name,
    subscription: sub && sub.status === 'active' ? sub : null,
  };
}

// --- OAuth ---
const router = express.Router();

function startOAuth(provider) {
  return (req, res) => {
    const cfg = provider === 'google'
      ? { clientId: config.googleClientId, url: 'https://accounts.google.com/o/oauth2/v2/auth',
          scope: 'openid email profile' }
      : { clientId: config.githubClientId, url: 'https://github.com/login/oauth/authorize',
          scope: 'read:user user:email' };
    if (!cfg.clientId) {
      return res.status(503).send(renderMessage('Ошибка конфигурации',
        `${provider === 'google' ? 'Google' : 'GitHub'} OAuth не настроен: задайте CLIENT_ID и CLIENT_SECRET в .env. Инструкция — в README.`));
    }
    const state = crypto.randomBytes(24).toString('hex');
    let redirect = '/account.html';
    if (typeof req.query.redirect === 'string' && req.query.redirect.startsWith('/') && !req.query.redirect.startsWith('//')) {
      redirect = req.query.redirect;
    }
    stmts.insertOauthState.run({ state, provider, redirect, created_at: now(), expires_at: now() + 10 * 60 * 1000 });
    const cb = `${config.baseUrl}/auth/${provider}/callback`;
    res.redirect(`${cfg.url}?client_id=${encodeURIComponent(cfg.clientId)}` +
      `&redirect_uri=${encodeURIComponent(cb)}&response_type=code` +
      `&scope=${encodeURIComponent(cfg.scope)}&state=${state}` +
      (provider === 'google' ? '&access_type=online&prompt=select_account' : ''));
  };
}

async function fetchJson(url, opts = {}, provider = '') {
  const res = await fetch(url, opts);
  const ct = res.headers.get('content-type') || '';
  const body = ct.includes('json') ? await res.json() : await res.text();
  if (!res.ok) {
    throw new Error(`${provider} ответил ${res.status}: ${typeof body === 'string' ? body.slice(0, 300) : JSON.stringify(body).slice(0, 300)}`);
  }
  return body;
}

async function handleCallback(provider, code) {
  const cb = `${config.baseUrl}/auth/${provider}/callback`;
  if (provider === 'google') {
    const token = await fetchJson('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.googleClientId,
        client_secret: config.googleClientSecret,
        code, grant_type: 'authorization_code', redirect_uri: cb,
      }),
    }, 'Google');
    const info = await fetchJson('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${token.access_token}` },
    }, 'Google');
    return { providerId: String(info.sub), email: info.email || null, name: info.name || info.email || 'Пользователь Google', avatar: info.picture || null };
  }
  const token = await fetchJson('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams({
      client_id: config.githubClientId,
      client_secret: config.githubClientSecret,
      code, redirect_uri: cb,
    }),
  }, 'GitHub');
  if (!token.access_token) throw new Error('GitHub не выдал access_token');
  const gh = (url) => fetchJson(url, { headers: { Authorization: `Bearer ${token.access_token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'nexus-server' } }, 'GitHub');
  const u = await gh('https://api.github.com/user');
  let email = u.email || null;
  if (!email) {
    try {
      const emails = await gh('https://api.github.com/user/emails');
      const primary = (emails || []).find((e) => e.primary && e.verified) || (emails || [])[0];
      email = primary ? primary.email : null;
    } catch { /* email не критичен */ }
  }
  return { providerId: String(u.id), email, name: u.name || u.login || 'Пользователь GitHub', avatar: u.avatar_url || null };
}

router.get('/auth/google', startOAuth('google'));
router.get('/auth/github', startOAuth('github'));

router.get('/auth/:provider(google|github)/callback', async (req, res) => {
  try {
    const { provider } = req.params;
    const { code, state, error } = req.query;
    if (error) throw new Error(`${provider}: ${error}`);
    if (!code || !state) throw new Error('Неполный ответ OAuth (нет code/state).');
    const st = stmts.findOauthState.get(String(state), now());
    stmts.deleteOauthState.run(String(state));
    if (!st || st.provider !== provider) throw new Error('Недействительный или просроченный OAuth state — попробуйте войти заново.');

    const profile = await handleCallback(provider, String(code));

    // Повторный вход восстанавливает прежний аккаунт: ищем по (provider, provider_id)
    let user = stmts.findUserByProvider.get(provider, profile.providerId);
    if (user) {
      stmts.updateUserProfile.run({ id: user.id, email: profile.email, name: profile.name, avatar: profile.avatar });
      user = stmts.findUserById.get(user.id);
    } else {
      const id = crypto.randomBytes(12).toString('hex');
      stmts.insertUser.run({
        id, provider, provider_id: profile.providerId,
        email: profile.email, name: profile.name, avatar: profile.avatar, created_at: now(),
      });
      user = stmts.findUserById.get(id);
    }

    // Новая серверная сессия авторизации
    const authToken = crypto.randomBytes(32).toString('hex');
    stmts.insertAuthSession.run(sha256(authToken), user.id, now(), now() + config.authSessionDays * 86400e3);
    res.setHeader('set-cookie', `${AUTH_COOKIE}=${authToken}; ${cookieOpts(config.authSessionDays * 86400e3)}`);
    res.redirect(st.redirect || '/account.html');
  } catch (e) {
    res.status(400).send(renderMessage('Ошибка входа', e.message));
  }
});

router.post('/auth/logout', (req, res) => {
  const cookies = parseCookies(req);
  if (cookies[AUTH_COOKIE]) stmts.deleteAuthSession.run(sha256(cookies[AUTH_COOKIE]));
  res.setHeader('set-cookie', `${AUTH_COOKIE}=; ${cookieOpts(0)}`);
  res.json({ ok: true });
});

// --- публичный профиль ---
router.get('/api/me', (req, res) => {
  const activeSub = req.user ? subscriptionOf(req.user.id) : null;
  const planKey = activeSub && activeSub.status === 'active' && PLANS[activeSub.plan] ? activeSub.plan : 'free';
  const plan = PLANS[planKey];
  res.json({
    user: publicUser(req.user),
    guestId: req.user ? null : req.guestId,
    isGuest: !req.user,
    plan: planKey,
    planName: plan.name,
    limits: plan.limits,
    adFree: plan.adFree,
    adsEnabled: config.adsEnabled && !plan.adFree,
    oauth: {
      google: Boolean(config.googleClientId),
      github: Boolean(config.githubClientId),
    },
    billingDemo: config.demoPurchases, // честный флаг: оплата не подключена
  });
});

function renderMessage(title, text) {
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>${title}</title>
<style>body{background:#0d0f14;color:#ebeef5;font-family:sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center}
a{color:#4f7cff}</style></head><body><div><h1>${title}</h1><p>${String(text).replace(/</g, '&lt;')}</p>
<p><a href="/">На главную</a></p></div></body></html>`;
}

module.exports = { router, attachIdentity, requireAuth, parseCookies, publicUser, subscriptionOf, AUTH_COOKIE, GUEST_COOKIE, renderMessage };
