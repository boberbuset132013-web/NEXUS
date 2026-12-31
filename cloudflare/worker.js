import { DurableObject } from "cloudflare:workers";

/* ===================== КОНСТАНТЫ ===================== */
const BROWSER_PORT = 6901;
const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const SESSION_MAX_LIFETIME_MS = 60 * 60 * 1000;
const MAX_CONCURRENT_SESSIONS = 1;
const CREATE_COOLDOWN_MS = 20 * 1000;
const COOKIE_NAME = "nexus_session";
const INTERNAL_HEADER = "x-nexus-internal";

const GLOBAL_MAX_SESSIONS = 6;      // всего живых сессий на узел
const SESSION_COOKIE_PREFIX = "nexus_st_";
const SESSION_COOKIE_MAXAGE = 30 * 24 * 3600;

const AUTH_COOKIE = "nexus_auth";
const AUTH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const GUEST_COOKIE = "nexus_guest";
const GUEST_TTL_SECONDS = 31536000;

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' data: https:",
  "font-src 'self' data: https:",
  "connect-src 'self'",
  "media-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "upgrade-insecure-requests",
].join("; ");

const DENY_PATH = /^\/(\.git|\.env|\.aws|node_modules|wrangler|package(-lock)?\.json|server\/src)/i;

const PUBLIC_PLANS = [
  { key: "free", name: "Free", priceRub: 0, adFree: false, limits: { maxSessions: 1, sessionMinutes: 999999, idleMinutes: 999999, resolution: "1280x800" }, features: ["Удалённый браузер Chromium", "1 сессия одновременно", "Безлимитное время работы", "Разрешение 1280×800", "С рекламой"] },
  { key: "pro", name: "Pro", priceRub: 200, adFree: true, limits: { maxSessions: 2, sessionMinutes: 999999, idleMinutes: 999999, resolution: "1600x900" }, features: ["Всё из Free, без рекламы", "2 сессии одновременно", "Безлимитное время работы", "Разрешение 1600×900"] },
  { key: "proplus", name: "Plus", priceRub: 399, adFree: true, limits: { maxSessions: 4, sessionMinutes: 999999, idleMinutes: 999999, resolution: "1920x1080" }, features: ["Всё из Pro", "4 сессии одновременно", "Безлимитное время работы", "Разрешение 1920×1080"] },
];

/* ===================== УТИЛИТЫ ===================== */
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

function secure(res) {
  const h = new Headers(res.headers);
  h.set("X-Content-Type-Options", "nosniff");
  h.set("X-Frame-Options", "SAMEORIGIN");
  h.set("Referrer-Policy", "strict-origin-when-cross-origin");
  h.set("Permissions-Policy", "geolocation=(), microphone=(), camera=(), payment=(), usb=(), magnetometer=(), gyroscope=()");
  h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  h.set("Content-Security-Policy", CSP);
  h.delete("x-powered-by");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

function randomHex(bytes = 16) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (v) => v.toString(16).padStart(2, "0")).join("");
}

async function hashText(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function isInternal(request) {
  return request.headers.get(INTERNAL_HEADER) === "1";
}

function getCookie(request, name) {
  const cookieHeader = request.headers.get("cookie") || "";
  for (const part of cookieHeader.split(";")) {
    const t = part.trim();
    const i = t.indexOf("=");
    if (i > 0 && t.slice(0, i) === name) return t.slice(i + 1);
  }
  return null;
}
const cookieValue = getCookie;

async function internalSessionRequest(stub, path, body) {
  return stub.fetch(`https://nexus-internal.invalid${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { [INTERNAL_HEADER]: "1", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function managerRequest(env, path, body) {
  const id = env.SESSION_MANAGER.idFromName("global");
  return internalSessionRequest(env.SESSION_MANAGER.get(id), path, body);
}

async function rateLimit(env, bucket, key, limit, windowMs) {
  const r = await managerRequest(env, "/rl", { bucket, key: String(key || "anon"), limit, windowMs });
  const d = await r.json().catch(() => ({ ok: true }));
  return d;
}

function tooMany(retry) {
  return json({ error: "Слишком много запросов. Подождите немного." }, 429, { "retry-after": String(retry || 30) });
}

async function pkceChallenge(verifier) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const binary = Array.from(new Uint8Array(digest), (b) => String.fromCharCode(b)).join("");
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function fixedTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function sameOrigin(request, url) {
  const origin = request.headers.get("origin");
  if (origin && origin === url.origin) return true;
  if (request.headers.get("x-nexus-origin") === url.origin) return true;
  if (request.headers.get("sec-fetch-site") === "same-origin") return true;
  const ref = request.headers.get("referer") || "";
  if (ref === url.origin || ref.startsWith(url.origin + "/")) return true;
  return false;
}

function accountCookie(token, maxAge) {
  return `${AUTH_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function clearAuthCookies() {
  const exp = "Expires=Thu, 01 Jan 1970 00:00:00 GMT";
  return [
    `${AUTH_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0; ${exp}`,
    `${AUTH_COOKIE}=; Path=/; Max-Age=0; ${exp}`,
    `nexus_sid=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0; ${exp}`,
    `nexus_sid=; Path=/; Max-Age=0; ${exp}`,
  ];
}

function sessionCookie(sid, token, maxAge) {
  return `${SESSION_COOKIE_PREFIX}${sid}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function oauthStateCookie(provider, state) {
  return `nexus_oauth_${provider}=${state}; Path=/auth/${provider}/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
}

function clearOAuthStateCookie(provider) {
  return `nexus_oauth_${provider}=; Path=/auth/${provider}/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

/* ===== Анти-SSRF: куда браузеру можно переходить ===== */
function safeNavUrl(raw) {
  let s = String(raw || "").trim();
  if (!s || s.length > 2000) return null;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) s = "https://" + s;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return null;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return null;
  if (host === "metadata" || host === "metadata.google.internal") return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const p = host.split(".").map(Number);
    if (p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    if (p[0] === 0 || p[0] === 10 || p[0] === 127) return null;
    if (p[0] === 169 && p[1] === 254) return null;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return null;
    if (p[0] === 192 && p[1] === 168) return null;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return null;
    if (p[0] >= 224) return null;
  }
  if (host.includes(":")) {
    if (host === "::" || host === "::1") return null;
    if (/^(fe80|fc|fd|ff)/i.test(host)) return null;
  }
  return u.toString();
}

function publicAccount(user) {
  const subscription = { ...(user.subscription || {}) };
  if (subscription.status === "active" && subscription.expiresAt && subscription.expiresAt <= Date.now()) {
    subscription.status = "expired";
  }
  const effectivePlan = subscription.status === "active" ? (subscription.plan || "free") : "free";
  return {
    id: user.id,
    name: user.name || "Пользователь NEXUS",
    email: user.email || null,
    avatarUrl: user.avatarUrl || null,
    provider: user.provider,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    lastSeenAt: user.lastSeenAt || user.lastLoginAt,
    loginCount: user.loginCount || 0,
    subscription,
    effectivePlan,
    purchases: Array.isArray(user.purchases) ? user.purchases : [],
  };
}

async function getSignedInAccount(request, env) {
  const token = cookieValue(request, AUTH_COOKIE);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const response = await managerRequest(env, "/account/me", { tokenHash: await hashText(token) });
  if (!response.ok) return null;
  const data = await response.json();
  return data.account || null;
}

async function ownerIdFor(request, env) {
  const account = await getSignedInAccount(request, env);
  if (account) return account.id;
  const guestId = cookieValue(request, GUEST_COOKIE);
  if (/^[a-f0-9]{32}$/.test(guestId || "")) return "guest:" + guestId;
  return null;
}

function clientIp(request) {
  return request.headers.get("cf-connecting-ip") || "unknown";
}

/* ===================== OAUTH ===================== */
async function startOAuth(request, env, provider) {
  const rl = await rateLimit(env, "oauth", clientIp(request), 12, 600000);
  if (!rl.ok) return tooMany(rl.retry);

  const clientId = provider === "google" ? env.GOOGLE_CLIENT_ID : env.GITHUB_CLIENT_ID;
  if (!clientId) return json({ error: `Вход через ${provider} ещё не настроен. Не добавлен Client ID.` }, 503);

  const state = randomHex(32);
  const codeVerifier = randomHex(32);
  const codeChallenge = await pkceChallenge(codeVerifier);
  const saved = await managerRequest(env, "/oauth/state", {
    provider, state, codeVerifier, expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
  });
  if (!saved.ok) return json({ error: "Не удалось начать регистрацию." }, 503);

  const callback = new URL(request.url).origin + `/auth/${provider}/callback`;
  const authorization = new URL(provider === "google"
    ? "https://accounts.google.com/o/oauth2/v2/auth"
    : "https://github.com/login/oauth/authorize");
  authorization.searchParams.set("client_id", clientId);
  authorization.searchParams.set("redirect_uri", callback);
  authorization.searchParams.set("response_type", "code");
  authorization.searchParams.set("state", state);
  authorization.searchParams.set("code_challenge", codeChallenge);
  authorization.searchParams.set("code_challenge_method", "S256");

  if (provider === "google") {
    authorization.searchParams.set("scope", "openid email profile");
    authorization.searchParams.set("prompt", "select_account");
  } else {
    authorization.searchParams.set("scope", "read:user user:email");
  }

  return new Response(null, {
    status: 302,
    headers: {
      location: authorization.toString(),
      "set-cookie": oauthStateCookie(provider, state),
      "cache-control": "no-store",
    },
  });
}

async function completeOAuth(request, env, provider) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") || "";
  const cookieState = cookieValue(request, `nexus_oauth_${provider}`);
  const clearCookie = clearOAuthStateCookie(provider);

  if (!state || !cookieState || !fixedTimeEqual(state, cookieState) || !/^[a-f0-9]{64}$/.test(state)) {
    return new Response(null, {
      status: 302,
      headers: { location: "/?auth_error=" + encodeURIComponent("Проверка входа не пройдена. Попробуйте ещё раз."), "set-cookie": clearCookie, "cache-control": "no-store" },
    });
  }
  if (url.searchParams.get("error")) {
    return new Response(null, {
      status: 302,
      headers: { location: "/?auth_error=" + encodeURIComponent("Вход отменён."), "set-cookie": clearCookie, "cache-control": "no-store" },
    });
  }

  try {
    const code = url.searchParams.get("code");
    if (!code) throw new Error("Провайдер не вернул код входа.");
    const callback = url.origin + `/auth/${provider}/callback`;
    const stateResponse = await managerRequest(env, "/oauth/inspect", { state, provider });
    if (!stateResponse.ok) throw new Error("Проверка OAuth истекла. Повторите вход.");
    const stateData = await stateResponse.json();
    const codeVerifier = stateData.codeVerifier;
    if (typeof codeVerifier !== "string" || codeVerifier.length < 43) throw new Error("Не удалось подтвердить OAuth PKCE.");

    let profile;

    if (provider === "google") {
      if (!env.GOOGLE_CLIENT_SECRET) throw new Error("Не настроен Google Client Secret.");
      const form = new URLSearchParams({
        code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: callback, grant_type: "authorization_code", code_verifier: codeVerifier,
      });
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: form, signal: AbortSignal.timeout(10000),
      });
      const tokenData = await tokenResponse.json();
      if (!tokenResponse.ok || !tokenData.access_token) throw new Error("Google не подтвердил вход.");
      const userResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { authorization: "Bearer " + tokenData.access_token },
        signal: AbortSignal.timeout(10000),
      });
      profile = await userResponse.json();
      if (!userResponse.ok || !profile.sub || profile.email_verified !== true) {
        throw new Error("Не удалось подтвердить Google-аккаунт и его email.");
      }
      profile.id = String(profile.sub);
      profile.name = profile.name || profile.email;
      profile.avatarUrl = profile.picture || null;
    } else {
      if (!env.GITHUB_CLIENT_SECRET) throw new Error("Не настроен GitHub Client Secret.");
      const githubTokenForm = new URLSearchParams({
        client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET,
        code, redirect_uri: callback, code_verifier: codeVerifier,
      });
      const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
        body: githubTokenForm, signal: AbortSignal.timeout(10000),
      });
      const tokenData = await tokenResponse.json();
      if (!tokenResponse.ok || !tokenData.access_token) throw new Error("GitHub не подтвердил вход.");
      const headers = {
        authorization: "Bearer " + tokenData.access_token,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "NEXUS",
      };
      const userResponse = await fetch("https://api.github.com/user", { headers, signal: AbortSignal.timeout(10000) });
      profile = await userResponse.json();
      if (!userResponse.ok || !profile.id) throw new Error("Не удалось получить GitHub-профиль.");

      let email = profile.email || null;
      if (!email) {
        const emailsResponse = await fetch("https://api.github.com/user/emails", { headers, signal: AbortSignal.timeout(10000) });
        if (emailsResponse.ok) {
          const emails = await emailsResponse.json();
          const verified = Array.isArray(emails) ? emails.find((i) => i.primary && i.verified) : null;
          email = verified ? verified.email : null;
        }
      }
      profile.id = String(profile.id);
      profile.email = email;
      profile.name = profile.name || profile.login || email;
      profile.avatarUrl = profile.avatar_url || null;
    }

    const authToken = randomHex(32);
    const saved = await managerRequest(env, "/oauth/complete", {
      state, provider,
      profile: {
        id: String(profile.id),
        name: String(profile.name || "Пользователь NEXUS").slice(0, 120),
        email: profile.email ? String(profile.email).slice(0, 254) : null,
        avatarUrl: profile.avatarUrl ? String(profile.avatarUrl).slice(0, 1000) : null,
      },
      authTokenHash: await hashText(authToken),
      authExpiresAt: Date.now() + AUTH_TTL_MS,
    });
    if (!saved.ok) throw new Error("Не удалось сохранить аккаунт. Повторите вход.");

    const headers = new Headers({ location: "/", "cache-control": "no-store" });
    headers.append("set-cookie", clearCookie);
    headers.append("set-cookie", accountCookie(authToken, Math.floor(AUTH_TTL_MS / 1000)));
    return new Response(null, { status: 302, headers });
  } catch (error) {
    console.error("NEXUS OAuth error", provider, error.message);
    return new Response(null, {
      status: 302,
      headers: { location: "/?auth_error=" + encodeURIComponent(error.message || "Ошибка входа."), "set-cookie": clearCookie, "cache-control": "no-store" },
    });
  }
}

/* ===================== GUARD.JS (отдаётся воркером) ===================== */
const GUARD_JS = `(function(){
  'use strict';
  if (window.__NX_GUARD__) return; window.__NX_GUARD__ = true;

  try {
    if (window.top !== window.self) {
      var same = false;
      try { same = window.top.location.origin === location.origin; } catch(e) {}
      if (!same) {
        document.documentElement.innerHTML = '<body style="font-family:sans-serif;padding:40px;text-align:center"><h2>Откройте сайт напрямую</h2><p><a href="' + location.origin + '">' + location.host + '</a></p></body>';
        return;
      }
    }
  } catch(e) {}

  var SS_SID = 'nx_sid', SS_TOK = 'nx_tok';
  function ssGet(k){ try { return sessionStorage.getItem(k); } catch(e){ return null; } }
  function ssSet(k,v){ try { sessionStorage.setItem(k,v); } catch(e){} }

  var params = new URLSearchParams(location.search);
  var sid = params.get('sid');
  var tok = params.get('token');
  var isBrowserPage = /\\/browser\\.html$/.test(location.pathname);

  if (isBrowserPage && sid && /^[a-f0-9]{12}$/.test(sid)) {
    if (tok && /^[a-f0-9]{48}$/.test(tok)) {
      ssSet(SS_SID, sid); ssSet(SS_TOK, tok);
    } else {
      var sSid = ssGet(SS_SID), sTok = ssGet(SS_TOK);
      if (sSid === sid && sTok && /^[a-f0-9]{48}$/.test(sTok)) {
        params.set('token', sTok);
        try { history.replaceState({}, '', location.pathname + '?' + params.toString()); } catch(e){}
      }
    }
  }

  var origFetch = window.fetch;
  window.fetch = function(input, init){
    try {
      var u = typeof input === 'string' ? input : (input && input.url) || '';
      init = init || {};
      var m = String(init.method || (input && input.method) || 'GET').toUpperCase();
      var h = new Headers(init.headers || (input && input.headers) || {});
      if (/\\/api\\/session\\/[a-f0-9]{12}/.test(u)) {
        var t = ssGet(SS_TOK);
        if (t && !h.has('x-nexus-session-token')) h.set('x-nexus-session-token', t);
      }
      var local = u.charAt(0) === '/' || u.indexOf(location.origin) === 0;
      if (local && m !== 'GET' && m !== 'HEAD' && !h.has('x-nexus-origin')) h.set('x-nexus-origin', location.origin);
      init.headers = h;
      if (!init.credentials) init.credentials = 'same-origin';
      return origFetch(input, init);
    } catch(e) { return origFetch(input, init); }
  };

  window.addEventListener('load', function(){
    setTimeout(function(){
      try {
        var p = new URLSearchParams(location.search);
        if (p.has('token')) {
          p.delete('token');
          history.replaceState({}, '', location.pathname + (p.toString() ? '?' + p.toString() : ''));
        }
      } catch(e){}
    }, 2500);
  });

  function truth(){
    origFetch('/api/me', { credentials: 'same-origin', cache: 'no-store' })
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(d){
        if (!d) return;
        try {
          localStorage.removeItem('nexus-demo-plan');
          localStorage.removeItem('nexus-purchases');
          if (!d.authenticated) localStorage.removeItem('nx_me');
        } catch(e){}
        if (!d.authenticated && /\\/account\\.html$/.test(location.pathname)) location.replace('/');
        if (isBrowserPage && !sid) location.replace('/');
      })
      .catch(function(){});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', truth, { once: true });
  else truth();
})();`;

class GuardInjector {
  element(el) {
    el.append('<script src="/js/guard.js"></script>', { html: true });
  }
}

/* ===================== ГЛАВНЫЙ ОБРАБОТЧИК ===================== */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const respond = async () => {
      /* --- запрет служебных путей --- */
      if (DENY_PATH.test(url.pathname) || url.pathname.includes("..")) {
        return new Response("Not found", { status: 404 });
      }

      /* --- guard.js --- */
      if (url.pathname === "/js/guard.js" && request.method === "GET") {
        return new Response(GUARD_JS, {
          headers: {
            "content-type": "application/javascript; charset=utf-8",
            "cache-control": "public, max-age=300",
          },
        });
      }

      /* --- health --- */
      if (url.pathname === "/api/health" && request.method === "GET") {
        return json({ ok: true, service: "NEXUS" }, 200, { "cache-control": "no-store" });
      }

      /* --- OAuth --- */
      if ((url.pathname === "/auth/google" || url.pathname === "/auth/google/start") && request.method === "GET") return startOAuth(request, env, "google");
      if ((url.pathname === "/auth/github" || url.pathname === "/auth/github/start") && request.method === "GET") return startOAuth(request, env, "github");
      if (url.pathname === "/auth/google/callback" && request.method === "GET") return completeOAuth(request, env, "google");
      if (url.pathname === "/auth/github/callback" && request.method === "GET") return completeOAuth(request, env, "github");

      /* --- аккаунт --- */
      if ((url.pathname === "/api/account" || url.pathname === "/api/me") && request.method === "GET") {
        const account = await getSignedInAccount(request, env);
        const guestId = cookieValue(request, GUEST_COOKIE) || randomHex(16);
        const planKey = account?.effectivePlan === "pro_plus" ? "proplus" : (account?.effectivePlan || "free");
        const plan = PUBLIC_PLANS.find((i) => i.key === planKey) || PUBLIC_PLANS[0];
        const user = account ? { ...account, avatar: account.avatarUrl, plan: plan.key, planName: plan.name } : null;

        const headers = { "cache-control": "no-store" };
        if (!cookieValue(request, GUEST_COOKIE)) {
          headers["set-cookie"] = `${GUEST_COOKIE}=${guestId}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${GUEST_TTL_SECONDS}`;
        }
        return json({
          authenticated: Boolean(account), account, user,
          guestId: account ? null : guestId, isGuest: !account,
          plan: plan.key, planName: plan.name, limits: plan.limits,
          adFree: plan.adFree, adsEnabled: !plan.adFree,
          oauth: {
            google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
            github: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
          },
          billingDemo: false,
        }, 200, headers);
      }

      /* --- тарифы --- */
      if (url.pathname === "/api/plans" && request.method === "GET") {
        return json({ plans: PUBLIC_PLANS, billingDemo: false }, 200, { "cache-control": "public, max-age=300" });
      }

      /* --- выход --- */
      if (url.pathname === "/api/logout" || url.pathname === "/auth/logout") {
        if (!["GET", "POST"].includes(request.method)) return json({ error: "Метод не поддерживается." }, 405);
        if (request.method === "POST" && !sameOrigin(request, url)) return json({ error: "Недопустимый источник запроса." }, 403);

        const token = cookieValue(request, AUTH_COOKIE);
        if (token && /^[a-f0-9]{64}$/.test(token)) {
          await managerRequest(env, "/account/logout", { tokenHash: await hashText(token) });
        }
        const headers = new Headers({ "cache-control": "no-store" });
        clearAuthCookies().forEach((c) => headers.append("set-cookie", c));
        if (request.method === "GET") {
          headers.set("location", "/");
          return new Response(null, { status: 302, headers });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { ...Object.fromEntries(headers), "content-type": "application/json; charset=utf-8" } });
      }

      /* --- убить свои сессии --- */
      if (url.pathname === "/api/sessions/kill" && request.method === "POST") {
        if (!sameOrigin(request, url)) return json({ error: "Недопустимый источник запроса." }, 403);
        const ownerId = await ownerIdFor(request, env);
        if (!ownerId) return json({ ok: true, killed: 0 });
        const rl = await rateLimit(env, "kill", ownerId, 10, 60000);
        if (!rl.ok) return tooMany(rl.retry);
        const r = await managerRequest(env, "/kill-owner", { ownerId });
        return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      }

      /* --- ПОКУПКА: без оплаты тариф не активируется НИКОГДА --- */
      if (url.pathname === "/api/billing/purchase" && request.method === "POST") {
        if (!sameOrigin(request, url)) return json({ error: "Недопустимый источник запроса." }, 403);
        const account = await getSignedInAccount(request, env);
        if (!account) return json({ error: "Войдите, чтобы оформить подписку." }, 401);
        const rl = await rateLimit(env, "bill", account.id, 6, 600000);
        if (!rl.ok) return tooMany(rl.retry);
        const body = await request.json().catch(() => ({}));
        const plan = String(body.plan || "");
        if (!["pro", "proplus"].includes(plan)) return json({ error: "Неизвестный тариф." }, 400);
        console.log("BILLING attempt", account.id, plan);
        return json({
          error: "Платёжная система не подключена. Тариф не может быть активирован без оплаты.",
          plan, activated: false,
        }, 503);
      }

      /* --- админ: ручная активация после реальной оплаты --- */
      if (url.pathname === "/api/admin/subscription" && request.method === "POST") {
        const key = request.headers.get("x-nexus-admin-key") || "";
        if (!env.NEXUS_ADMIN_KEY || String(env.NEXUS_ADMIN_KEY).length < 32) {
          return json({ error: "Админ-доступ отключён." }, 403);
        }
        const rl = await rateLimit(env, "admin", clientIp(request), 5, 900000);
        if (!rl.ok) return tooMany(rl.retry);
        if (!fixedTimeEqual(key, String(env.NEXUS_ADMIN_KEY))) {
          console.log("ADMIN denied", clientIp(request));
          return json({ error: "Нет доступа." }, 403);
        }
        const body = await request.json().catch(() => null);
        if (!body) return json({ error: "Некорректный JSON." }, 400);
        const saved = await managerRequest(env, "/admin/subscription", body);
        console.log("ADMIN ok", clientIp(request), body.userId, body.plan);
        return new Response(await saved.text(), { status: saved.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      }

      /* --- создание сессии --- */
      if (url.pathname === "/api/session" && request.method === "POST") {
        if (!sameOrigin(request, url)) return json({ error: "Недопустимый источник запроса." }, 403);
        if (!env.BROWSER_NODE_URL) return json({ error: "Браузерный узел не настроен. Добавьте BROWSER_NODE_URL в Cloudflare Worker." }, 503);

        const account = await getSignedInAccount(request, env);
        let guestId = cookieValue(request, GUEST_COOKIE);
        const needsGuestCookie = !account && !/^[a-f0-9]{32}$/.test(guestId || "");
        if (needsGuestCookie) guestId = randomHex(16);

        const ownerId = account ? account.id : "guest:" + guestId;
        const response = await managerRequest(env, "/create-node", {
          userId: ownerId, publicOrigin: url.origin, ip: clientIp(request),
        });

        const headers = new Headers(response.headers);
        if (needsGuestCookie) {
          headers.append("set-cookie", `${GUEST_COOKIE}=${guestId}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${GUEST_TTL_SECONDS}`);
        }
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
      }

      /* --- прокси сессии --- */
      const nodeApi = url.pathname.match(/^\/api\/session\/([a-f0-9]{12})(?:\/(navigate|screenshot|input))?$/);
      if (nodeApi) {
        const sessionId = nodeApi[1];
        const action = nodeApi[2] || "status";
        const method = request.method;
        if (!["GET", "POST", "DELETE"].includes(method)) return json({ error: "Метод не поддерживается." }, 405);
        if (method === "POST" && !sameOrigin(request, url)) return json({ error: "Недопустимый источник запроса." }, 403);

        const headerToken = request.headers.get("x-nexus-session-token") || "";
        const cookieToken = cookieValue(request, SESSION_COOKIE_PREFIX + sessionId) || "";
        const ownerId = await ownerIdFor(request, env);

        let body = {};
        if (method === "POST") {
          body = await request.json().catch(() => ({}));
          if (body && typeof body === "object") {
            if (typeof body.text === "string" && body.text.length > 5000) body.text = body.text.slice(0, 5000);
            if (typeof body.key === "string" && body.key.length > 40) return json({ error: "Некорректная клавиша." }, 400);
            if (body.action === "navigate" || action === "navigate") {
              const clean = safeNavUrl(body.url);
              if (!clean) return json({ error: "Этот адрес запрещён политикой безопасности." }, 400);
              body.url = clean;
            }
          }
        }

        const payload = {
          sessionId, action, method, ownerId, body,
          tokenHash: await hashText(headerToken),
          cookieTokenHash: await hashText(cookieToken),
        };
        const response = await managerRequest(env, "/node-proxy", payload);
        return new Response(response.body, {
          status: response.status,
          headers: {
            "content-type": response.headers.get("content-type") || "application/json; charset=utf-8",
            "cache-control": "no-store",
          },
        });
      }

      /* --- legacy контейнерный путь --- */
      const match = url.pathname.match(/^\/s\/([a-f0-9]{12})(\/.*)?$/);
      if (match) {
        const sessionId = match[1];
        const innerPath = match[2] || "/";
        if (innerPath.startsWith("/__")) return new Response("Not found", { status: 404 });
        if (!env.BROWSER_SESSIONS) return json({ error: "Сервер браузера пока не подключён." }, 503);
        const stubId = env.BROWSER_SESSIONS.idFromName(sessionId);
        const headers = new Headers(request.headers);
        headers.set("x-nexus-session-prefix", `/s/${sessionId}`);
        const internalUrl = new URL(request.url);
        internalUrl.pathname = innerPath;
        const forwarded = new Request(internalUrl, request);
        for (const [k, v] of headers) forwarded.headers.set(k, v);
        return env.BROWSER_SESSIONS.get(stubId).fetch(forwarded);
      }

      /* --- статика + внедрение guard.js --- */
      const asset = await env.ASSETS.fetch(request);
      const ct = asset.headers.get("content-type") || "";
      if (ct.includes("text/html") && request.method === "GET") {
        return new HTMLRewriter().on("head", new GuardInjector()).transform(asset);
      }
      return asset;
    };

    try {
      return secure(await respond());
    } catch (e) {
      console.error("NEXUS worker error", e && e.message);
      return secure(json({ error: "Внутренняя ошибка сервера." }, 500, { "cache-control": "no-store" }));
    }
  },
};

/* ===================== SESSION MANAGER ===================== */
export class SessionManager extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rl = new Map();
  }

  rlCheck(bucket, key, limit, windowMs) {
    const k = bucket + ":" + key;
    const now = Date.now();
    let rec = this.rl.get(k);
    if (!rec || now - rec.start >= windowMs) rec = { start: now, n: 0 };
    rec.n++;
    this.rl.set(k, rec);
    if (this.rl.size > 5000) {
      for (const [kk, v] of this.rl) if (now - v.start > 3600000) this.rl.delete(kk);
    }
    if (rec.n > limit) return { ok: false, retry: Math.max(1, Math.ceil((rec.start + windowMs - now) / 1000)) };
    return { ok: true };
  }

  async fetch(request) {
    if (!isInternal(request)) return new Response("Not found", { status: 404 });
    const url = new URL(request.url);
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

    if (url.pathname === "/rl") {
      const b = await request.json().catch(() => ({}));
      return json(this.rlCheck(String(b.bucket || "x"), String(b.key || "anon"), Number(b.limit) || 60, Number(b.windowMs) || 60000));
    }
    if (url.pathname === "/create") return this.createSession(request);
    if (url.pathname === "/create-node") return this.createNodeSession(request);
    if (url.pathname === "/node-proxy") return this.proxyNodeSession(request);
    if (url.pathname === "/kill-owner") return this.killOwner(request);
    if (url.pathname === "/oauth/state") return this.saveOAuthState(request);
    if (url.pathname === "/oauth/inspect") return this.inspectOAuthState(request);
    if (url.pathname === "/oauth/complete") return this.completeOAuth(request);
    if (url.pathname === "/account/me") return this.getAccount(request);
    if (url.pathname === "/account/logout") return this.logout(request);
    if (url.pathname === "/admin/subscription") return this.setSubscription(request);

    return new Response("Not found", { status: 404 });
  }

  nodeBase() {
    return String(this.env.BROWSER_NODE_URL || "").replace(/\/$/, "");
  }

  nodeHeaders(jsonBody = false) {
    const h = {};
    if (this.env.BROWSER_NODE_TOKEN) h.authorization = "Bearer " + this.env.BROWSER_NODE_TOKEN;
    if (jsonBody) h["content-type"] = "application/json";
    return h;
  }

  dropNodeSession(nodeSessionId) {
    if (!nodeSessionId || !this.env.BROWSER_NODE_URL) return;
    fetch(this.nodeBase() + "/node/sessions/" + nodeSessionId, {
      method: "DELETE", headers: this.nodeHeaders(),
    }).catch(() => {});
  }

  async killOwner(request) {
    const body = await request.json().catch(() => ({}));
    const ownerId = String(body.ownerId || "");
    if (!ownerId) return json({ ok: true, killed: 0 });
    const all = await this.ctx.storage.list({ prefix: "node-session:" });
    let killed = 0;
    for (const [key, item] of all) {
      if (item && item.userId === ownerId) {
        await this.ctx.storage.delete(key);
        killed++;
        this.dropNodeSession(item.nodeSessionId);
      }
    }
    return json({ ok: true, killed });
  }

  async createNodeSession(request) {
    const body = await request.json().catch(() => ({}));
    const userId = String(body.userId || "");
    if (!userId || userId.length > 160) return json({ error: "Не удалось определить владельца сессии." }, 400);
    if (!this.env.BROWSER_NODE_URL) return json({ error: "Браузерный узел не настроен." }, 503);

    const ip = String(body.ip || "unknown");
    const ipKey = await hashText(ip);
    const rlIp = this.rlCheck("create-ip", ipKey, 6, 60000);
    if (!rlIp.ok) return json({ error: "Слишком много попыток запуска. Подождите минуту." }, 429, { "retry-after": String(rlIp.retry) });
    const rlUser = this.rlCheck("create-user", userId, 12, 60000);
    if (!rlUser.ok) return json({ error: "Слишком много попыток запуска. Подождите минуту." }, 429, { "retry-after": String(rlUser.retry) });

    const now = Date.now();
    const user = userId.startsWith("guest:") ? null : await this.ctx.storage.get("user:" + userId);
    const sub = user?.subscription || {};
    const active = sub.status === "active" && (!sub.expiresAt || sub.expiresAt > now);
    const rawKey = active ? String(sub.plan || "free") : "free";
    const key = rawKey === "pro_plus" ? "proplus" : rawKey;
    const plan = PUBLIC_PLANS.find((p) => p.key === key) || PUBLIC_PLANS[0];

    const all = await this.ctx.storage.list({ prefix: "node-session:" });
    const aliveOthers = [];
    const aliveMine = [];

    for (const [storageKey, item] of all) {
      if (!item) { await this.ctx.storage.delete(storageKey); continue; }
      const expired = item.expiresAt <= now || now - item.lastSeenAt >= item.idleTimeoutMs;
      let alive = false;
      if (!expired) {
        try {
          const probe = await fetch(this.nodeBase() + "/node/sessions/" + item.nodeSessionId, {
            headers: this.nodeHeaders(), signal: AbortSignal.timeout(8000),
          });
          alive = probe.ok;
        } catch { alive = false; }
      }
      if (!alive) {
        await this.ctx.storage.delete(storageKey);
        this.dropNodeSession(item.nodeSessionId);
        continue;
      }
      if (item.userId === userId) aliveMine.push({ storageKey, item });
      else aliveOthers.push({ storageKey, item });
    }

    // свои сверх лимита тарифа — заменяем старые
    while (aliveMine.length >= plan.limits.maxSessions) {
      aliveMine.sort((a, b) => a.item.createdAt - b.item.createdAt);
      const oldest = aliveMine.shift();
      await this.ctx.storage.delete(oldest.storageKey);
      this.dropNodeSession(oldest.item.nodeSessionId);
    }

    if (aliveOthers.length + aliveMine.length >= GLOBAL_MAX_SESSIONS) {
      return json({ error: "Серверы временно заняты. Пожалуйста, попробуйте немного позже." }, 503);
    }

    let nodeResponse;
    try {
      nodeResponse = await fetch(this.nodeBase() + "/node/sessions", {
        method: "POST", headers: this.nodeHeaders(true), body: "{}", signal: AbortSignal.timeout(30000),
      });
    } catch {
      return json({ error: "Браузерный узел временно недоступен." }, 503);
    }

    if (!nodeResponse.ok) {
      const detail = await nodeResponse.text();
      return json({
        error: nodeResponse.status === 429
          ? "Серверы временно заняты. Пожалуйста, попробуйте немного позже."
          : "Не удалось запустить Chromium: " + detail.slice(0, 160),
      }, nodeResponse.status === 429 ? 503 : 502);
    }

    const node = await nodeResponse.json();
    const sessionId = randomHex(6);
    const token = randomHex(24);
    const lifetimeMs = plan.limits.sessionMinutes * 60000;
    const record = {
      sessionId, userId, ipKey,
      nodeSessionId: node.sessionId,
      tokenHash: await hashText(token),
      plan: plan.key,
      createdAt: now, lastSeenAt: now,
      expiresAt: now + lifetimeMs,
      idleTimeoutMs: plan.limits.idleMinutes * 60000,
    };
    await this.ctx.storage.put("node-session:" + sessionId, record);

    const origin = String(body.publicOrigin || "");
    if (!origin.startsWith("https://")) {
      await this.ctx.storage.delete("node-session:" + sessionId);
      this.dropNodeSession(node.sessionId);
      return json({ error: "Некорректный адрес сайта." }, 500);
    }

    const shellUrl = `${origin}/browser.html?sid=${sessionId}&token=${token}`;
    return json({
      sessionId, url: shellUrl, shellUrl,
      expiresInSec: Math.floor(lifetimeMs / 1000),
      idleTimeoutSec: Math.floor(record.idleTimeoutMs / 1000),
      plan: plan.key,
    }, 200, { "set-cookie": sessionCookie(sessionId, token, SESSION_COOKIE_MAXAGE) });
  }

  async proxyNodeSession(request) {
    const body = await request.json().catch(() => ({}));
    const sid = String(body.sessionId || "");
    if (!/^[a-f0-9]{12}$/.test(sid)) return json({ error: "Некорректный идентификатор сессии." }, 400);

    const rl = this.rlCheck("proxy", sid, 300, 60000);
    if (!rl.ok) return json({ error: "Слишком много запросов к сессии." }, 429, { "retry-after": String(rl.retry) });

    const record = await this.ctx.storage.get("node-session:" + sid);
    if (!record) return json({ error: "Сессия не найдена." }, 404);

    const hashOk = (h) => /^[a-f0-9]{64}$/.test(h || "") && fixedTimeEqual(h, record.tokenHash);
    const tokenOk = hashOk(body.tokenHash) || hashOk(body.cookieTokenHash);
    const ownerOk = Boolean(body.ownerId) && record.userId === body.ownerId;
    if (!tokenOk && !ownerOk) {
      console.log("SESSION denied", sid, body.ownerId || "anon");
      return json({ error: "Нет доступа к сессии." }, 403);
    }

    const now = Date.now();
    if (record.expiresAt <= now || now - record.lastSeenAt >= record.idleTimeoutMs) {
      await this.ctx.storage.delete("node-session:" + sid);
      this.dropNodeSession(record.nodeSessionId);
      return json({ error: "Сессия завершена по времени или бездействию." }, 410);
    }

    const action = String(body.action || "status");
    const routes = { status: "", navigate: "/navigate", screenshot: "/screenshot", input: "/input" };
    if (!(action in routes)) return json({ error: "Неизвестная операция." }, 400);

    if (body.method === "DELETE") {
      await this.ctx.storage.delete("node-session:" + sid);
      this.dropNodeSession(record.nodeSessionId);
      return json({ ok: true });
    }

    const method = action === "status" || action === "screenshot" ? "GET" : "POST";
    try {
      const upstream = await fetch(
        this.nodeBase() + "/node/sessions/" + record.nodeSessionId + routes[action],
        {
          method,
          headers: this.nodeHeaders(method === "POST"),
          ...(method === "POST" ? { body: JSON.stringify(body.body || {}) } : {}),
          signal: AbortSignal.timeout(20000),
        }
      );

      if (upstream.status === 404) {
        await this.ctx.storage.delete("node-session:" + sid);
        return json({ error: "Сессия завершена на узле. Создайте новую." }, 410);
      }
      if (!upstream.ok) {
        return json({ error: "Браузерный узел вернул ошибку: " + upstream.status }, upstream.status);
      }

      record.lastSeenAt = now;
      await this.ctx.storage.put("node-session:" + sid, record);

      if (action === "status") {
        const data = await upstream.json();
        return json({
          ...data, sessionId: sid, plan: record.plan,
          expiresInSec: Math.max(0, Math.floor((record.expiresAt - now) / 1000)),
        });
      }

      return new Response(upstream.body, {
        status: upstream.status,
        headers: {
          "content-type": upstream.headers.get("content-type") || "application/json",
          "cache-control": "no-store",
        },
      });
    } catch {
      return json({ error: "Браузерный узел временно недоступен." }, 502);
    }
  }

  async saveOAuthState(request) {
    const body = await request.json().catch(() => ({}));
    if (!["google", "github"].includes(body.provider) || !/^[a-f0-9]{64}$/.test(body.state || "")) {
      return json({ error: "Некорректное состояние OAuth." }, 400);
    }
    if (typeof body.codeVerifier !== "string" || body.codeVerifier.length < 43 || body.codeVerifier.length > 128) {
      return json({ error: "Некорректный PKCE verifier." }, 400);
    }
    const now = Date.now();
    const oldStates = await this.ctx.storage.list({ prefix: "oauth:" });
    for (const [key, value] of oldStates) {
      if (!value || value.expiresAt <= now) await this.ctx.storage.delete(key);
    }
    await this.ctx.storage.put("oauth:" + body.state, {
      provider: body.provider,
      codeVerifier: body.codeVerifier,
      expiresAt: Math.min(Number(body.expiresAt) || 0, now + OAUTH_STATE_TTL_MS),
    });
    return json({ ok: true });
  }

  async inspectOAuthState(request) {
    const body = await request.json().catch(() => ({}));
    if (!/^[a-f0-9]{64}$/.test(body.state || "") || !["google", "github"].includes(body.provider)) {
      return json({ error: "Некорректное состояние OAuth." }, 400);
    }
    const record = await this.ctx.storage.get("oauth:" + body.state);
    if (!record || record.provider !== body.provider || record.expiresAt <= Date.now()) {
      return json({ error: "Срок проверки OAuth истёк." }, 403);
    }
    return json({ codeVerifier: record.codeVerifier });
  }

  async completeOAuth(request) {
    const body = await request.json().catch(() => ({}));
    const profile = body.profile || {};
    if (!["google", "github"].includes(body.provider) ||
        !/^[a-f0-9]{64}$/.test(body.state || "") ||
        !/^[a-f0-9]{64}$/.test(body.authTokenHash || "") ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(String(profile.id || ""))) {
      return json({ error: "Данные аккаунта некорректны." }, 400);
    }

    const now = Date.now();
    const result = await this.ctx.storage.transaction(async (txn) => {
      const stateKey = "oauth:" + body.state;
      const stateRecord = await txn.get(stateKey);
      if (!stateRecord || stateRecord.provider !== body.provider || stateRecord.expiresAt <= now) {
        await txn.delete(stateKey);
        return { error: "Срок проверки входа истёк. Попробуйте войти снова.", status: 403 };
      }
      await txn.delete(stateKey);

      const userId = body.provider + ":" + String(profile.id);
      const userKey = "user:" + userId;
      const existing = await txn.get(userKey);
      const user = existing || {
        id: userId, provider: body.provider,
        name: profile.name || "Пользователь NEXUS",
        email: profile.email || null, avatarUrl: profile.avatarUrl || null,
        createdAt: now, lastLoginAt: now, loginCount: 0,
        subscription: { plan: "free", status: "active", startedAt: now, expiresAt: null, features: [], updatedAt: now },
        purchases: [],
      };

      user.name = profile.name || user.name;
      user.email = profile.email || user.email || null;
      user.avatarUrl = profile.avatarUrl || user.avatarUrl || null;
      user.lastLoginAt = now;
      user.loginCount = (user.loginCount || 0) + 1;

      const authRecords = await txn.list({ prefix: "auth:" });
      for (const [authKey, authRecord] of authRecords) {
        if (!authRecord || authRecord.expiresAt <= now) await txn.delete(authKey);
      }

      await txn.put(userKey, user);
      await txn.put("auth:" + body.authTokenHash, {
        userId, createdAt: now,
        expiresAt: Math.min(Number(body.authExpiresAt) || now + AUTH_TTL_MS, now + AUTH_TTL_MS),
      });
      return { user };
    });

    if (result.error) return json({ error: result.error }, result.status);
    return json({ ok: true, account: publicAccount(result.user) });
  }

  async getAccount(request) {
    const body = await request.json().catch(() => ({}));
    if (!/^[a-f0-9]{64}$/.test(body.tokenHash || "")) return json({ error: "Не авторизован." }, 401);
    const authKey = "auth:" + body.tokenHash;
    const auth = await this.ctx.storage.get(authKey);
    if (!auth || auth.expiresAt <= Date.now()) {
      if (auth) await this.ctx.storage.delete(authKey);
      return json({ error: "Сессия входа истекла." }, 401);
    }
    const user = await this.ctx.storage.get("user:" + auth.userId);
    if (!user) return json({ error: "Аккаунт не найден." }, 404);
    if (!user.lastSeenAt || Date.now() - user.lastSeenAt > 3600000) {
      user.lastSeenAt = Date.now();
      await this.ctx.storage.put("user:" + auth.userId, user);
    }
    return json({ account: publicAccount(user) });
  }

  async logout(request) {
    const body = await request.json().catch(() => ({}));
    if (body.tokenHash && /^[a-f0-9]{64}$/.test(body.tokenHash)) {
      await this.ctx.storage.delete("auth:" + body.tokenHash);
    }
    return json({ ok: true });
  }

  async setSubscription(request) {
    const body = await request.json().catch(() => ({}));
    const userId = String(body.userId || "");
    const plan = String(body.plan || "");
    const status = String(body.status || "active");
    const allowedPlans = ["free", "pro", "pro_plus", "custom"];
    const allowedStatuses = ["active", "cancelled", "expired", "pending"];
    if (!userId || userId.length > 160 || !allowedPlans.includes(plan) || !allowedStatuses.includes(status)) {
      return json({ error: "Проверьте userId, plan и status." }, 400);
    }
    const user = await this.ctx.storage.get("user:" + userId);
    if (!user) return json({ error: "Пользователь не найден." }, 404);

    const startedAt = body.startedAt == null ? Date.now() : Number(body.startedAt);
    const expiresAt = body.expiresAt == null ? null : Number(body.expiresAt);
    if (!Number.isFinite(startedAt) || (expiresAt !== null && !Number.isFinite(expiresAt))) {
      return json({ error: "Даты должны быть Unix-временем в миллисекундах." }, 400);
    }
    const features = Array.isArray(body.features)
      ? body.features.filter((v) => typeof v === "string").slice(0, 50).map((v) => v.slice(0, 80))
      : [];
    const purchases = Array.isArray(body.purchases)
      ? body.purchases.filter((v) => v && typeof v === "object").slice(0, 100).map((v) => ({
          id: String(v.id || randomHex(8)).slice(0, 80),
          title: String(v.title || "Покупка NEXUS").slice(0, 120),
          purchasedAt: Number.isFinite(Number(v.purchasedAt)) ? Number(v.purchasedAt) : Date.now(),
          expiresAt: v.expiresAt == null ? null : Number(v.expiresAt),
        }))
      : user.purchases || [];

    user.subscription = { plan, status, startedAt, expiresAt, features, updatedAt: Date.now() };
    user.purchases = purchases;
    await this.ctx.storage.put("user:" + userId, user);
    return json({ ok: true, account: publicAccount(user) });
  }

  async createSession(request) {
    const body = await request.json().catch(() => ({}));
    const userId = String(body.userId || "");
    if (!userId || userId.length > 160) return json({ error: "Для создания браузера нужен аккаунт NEXUS." }, 401);
    if (!this.env.BROWSER_SESSIONS) return json({ error: "Сервер Chromium не подключён." }, 503);

    const now = Date.now();
    const user = await this.ctx.storage.get("user:" + userId);
    const subscription = user?.subscription || {};
    const subscriptionActive = subscription.status === "active" && (!subscription.expiresAt || subscription.expiresAt > now);
    const rawPlan = subscriptionActive ? String(subscription.plan || "free") : "free";
    const planKey = rawPlan === "pro_plus" ? "proplus" : rawPlan;
    const selectedPlan = PUBLIC_PLANS.find((i) => i.key === planKey) || PUBLIC_PLANS[0];
    const sessionLifetimeMs = selectedPlan.limits.sessionMinutes * 60 * 1000;
    const idleTimeoutMs = selectedPlan.limits.idleMinutes * 60 * 1000;
    const ipKey = await hashText(request.headers.get("cf-connecting-ip") || "unknown");
    const sessionId = randomHex(6);
    const token = randomHex(24);
    const sessionKey = `session:${sessionId}`;
    const expired = [];

    const reservation = await this.ctx.storage.transaction(async (txn) => {
      const records = await txn.list({ prefix: "session:" });
      const active = [];
      for (const [key, record] of records) {
        if (!record || record.expiresAt <= now) {
          await txn.delete(key);
          expired.push(key.slice("session:".length));
        } else active.push(record);
      }
      if (active.some((r) => r.ipKey === ipKey)) return { ok: false, status: 429, error: "У вас уже есть активная сессия NEXUS." };
      if (active.length >= MAX_CONCURRENT_SESSIONS) return { ok: false, status: 503, error: "Все места заняты. Попробуйте позже." };
      const cooldownKey = `rate:${ipKey}`;
      const lastCreated = await txn.get(cooldownKey);
      if (lastCreated && now - lastCreated < CREATE_COOLDOWN_MS) return { ok: false, status: 429, error: "Подождите немного перед созданием следующей сессии." };

      await txn.put(sessionKey, {
        sessionId, userId, ipKey, createdAt: now,
        expiresAt: now + sessionLifetimeMs, status: "starting", plan: selectedPlan.key,
      });
      return { ok: true };
    });

    for (const expiredId of expired) {
      const browserId = this.env.BROWSER_SESSIONS.idFromName(expiredId);
      await internalSessionRequest(this.env.BROWSER_SESSIONS.get(browserId), "/__close").catch(() => {});
    }
    if (!reservation.ok) return json({ error: reservation.error }, reservation.status);

    try {
      const browserId = this.env.BROWSER_SESSIONS.idFromName(sessionId);
      const browserStub = this.env.BROWSER_SESSIONS.get(browserId);
      const start = await internalSessionRequest(browserStub, "/__start", {
        sessionId, token, expiresAt: now + sessionLifetimeMs, idleTimeoutMs,
      });
      if (!start.ok) {
        const message = await start.text();
        throw new Error(message || `Контейнер вернул HTTP ${start.status}`);
      }
      await this.ctx.storage.put(sessionKey, {
        sessionId, userId, ipKey, createdAt: now,
        expiresAt: now + sessionLifetimeMs, status: "active", plan: selectedPlan.key,
      });
      await this.ctx.storage.put(`rate:${ipKey}`, now);

      const origin = request.headers.get("x-nexus-public-origin");
      if (!origin) throw new Error("Не удалось определить публичный адрес Worker.");
      const browserUrl = `${origin}/s/${sessionId}/vnc.html?token=${token}&autoconnect=true&resize=scale&path=%2Fs%2F${sessionId}%2Fwebsockify`;
      return json({
        sessionId, url: browserUrl, shellUrl: browserUrl,
        expiresInSec: Math.floor(sessionLifetimeMs / 1000),
        idleTimeoutSec: Math.floor(idleTimeoutMs / 1000),
        plan: selectedPlan.key,
      });
    } catch (error) {
      await this.ctx.storage.delete(sessionKey);
      const browserId = this.env.BROWSER_SESSIONS.idFromName(sessionId);
      await internalSessionRequest(this.env.BROWSER_SESSIONS.get(browserId), "/__close").catch(() => {});
      console.error("NEXUS session startup failed", error.message);
      return json({ error: `Не удалось запустить браузер: ${error.message}` }, 503);
    }
  }
}

/* ===================== LEGACY КОНТЕЙНЕР ===================== */
export class NexusBrowser extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.starting = undefined;
    this.monitoring = undefined;
    if (this.ctx.container?.running) {
      void this.ctx.blockConcurrencyWhile(async () => {
        const session = await this.ctx.storage.get("session");
        await this.ctx.container.setInactivityTimeout(session?.idleTimeoutMs || SESSION_IDLE_TIMEOUT_MS);
      });
      this.observeExit();
    }
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/__")) {
      if (!isInternal(request)) return new Response("Not found", { status: 404 });
      if (url.pathname === "/__start" && request.method === "POST") return this.startSession(request);
      if (url.pathname === "/__status" && request.method === "GET") {
        const session = await this.ctx.storage.get("session");
        return json({ active: Boolean(session), running: Boolean(this.ctx.container?.running), expiresAt: session?.expiresAt || null });
      }
      if (url.pathname === "/__close" && (request.method === "POST" || request.method === "GET")) {
        await this.closeSession();
        return json({ ok: true });
      }
      return new Response("Not found", { status: 404 });
    }

    const session = await this.ctx.storage.get("session");
    if (!session || session.expiresAt <= Date.now()) {
      await this.closeSession();
      return json({ error: "Сессия завершена. Создайте новую." }, 410);
    }

    const prefix = request.headers.get("x-nexus-session-prefix") || "";
    const token = url.searchParams.get("token");

    if (token) {
      if (!fixedTimeEqual(token, session.token) || request.method !== "GET" || url.pathname !== "/vnc.html") {
        return json({ error: "Недействительный токен сессии." }, 403);
      }
      const cleanUrl = new URL(request.url);
      cleanUrl.searchParams.delete("token");
      return new Response(null, {
        status: 302,
        headers: {
          location: `${prefix}${cleanUrl.pathname}${cleanUrl.search}`,
          "set-cookie": `${COOKIE_NAME}=${session.token}; Path=${prefix}/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.max(0, Math.floor((session.expiresAt - Date.now()) / 1000))}`,
          "cache-control": "no-store",
        },
      });
    }

    const c = getCookie(request, COOKIE_NAME);
    if (!c || !fixedTimeEqual(c, session.token)) return json({ error: "Нет доступа к этой сессии." }, 403);

    try {
      await this.ensureContainer();
      const upstreamUrl = new URL(request.url);
      upstreamUrl.protocol = "http:";
      upstreamUrl.hostname = "container";
      upstreamUrl.port = String(BROWSER_PORT);
      upstreamUrl.searchParams.delete("token");
      const upstreamRequest = new Request(upstreamUrl, request);
      upstreamRequest.headers.delete("host");
      upstreamRequest.headers.delete("x-nexus-session-prefix");
      return this.ctx.container.getTcpPort(BROWSER_PORT).fetch(upstreamRequest);
    } catch (error) {
      console.error("NEXUS browser proxy failed", error.message);
      return json({ error: `Браузер временно недоступен: ${error.message}` }, 502);
    }
  }

  async startSession(request) {
    const body = await request.json().catch(() => ({}));
    if (typeof body.token !== "string" || !/^[a-f0-9]{48}$/.test(body.token)) {
      return json({ error: "Некорректный токен сессии." }, 400);
    }
    const current = await this.ctx.storage.get("session");
    if (current && current.expiresAt > Date.now()) return json({ error: "Сессия уже создана." }, 409);

    const session = {
      token: body.token, sessionId: body.sessionId, createdAt: Date.now(),
      expiresAt: Number(body.expiresAt) || Date.now() + SESSION_MAX_LIFETIME_MS,
      idleTimeoutMs: Number(body.idleTimeoutMs) || SESSION_IDLE_TIMEOUT_MS,
    };
    await this.ctx.storage.put("session", session);
    await this.ctx.storage.setAlarm(session.expiresAt);
    try {
      await this.ensureContainer();
      return json({ ok: true });
    } catch (error) {
      await this.closeSession();
      console.error("NEXUS container startup failed", error.message);
      return json({ error: error.message }, 503);
    }
  }

  async ensureContainer() {
    this.starting ??= this.startAndWait().finally(() => { this.starting = undefined; });
    return this.starting;
  }

  async startAndWait() {
    const container = this.ctx.container;
    if (!container) throw new Error("Cloudflare Container binding отсутствует.");
    const session = await this.ctx.storage.get("session");
    const idleTimeoutMs = session?.idleTimeoutMs || SESSION_IDLE_TIMEOUT_MS;
    if (!container.running) {
      container.start({ image: container.images.browser, instance: "standard-1", enableInternet: true });
    }
    this.observeExit();
    await container.setInactivityTimeout(idleTimeoutMs);
    const port = container.getTcpPort(BROWSER_PORT);
    let lastError;
    for (let attempt = 0; attempt < 90; attempt++) {
      try {
        const response = await port.fetch("http://container/", { signal: AbortSignal.timeout(2000) });
        await response.body?.cancel();
        if (response.ok) return;
        lastError = new Error(`NEXUS gateway HTTP ${response.status}`);
      } catch (error) { lastError = error; }
      await scheduler.wait(1000);
    }
    throw new Error(`KasmVNC не запустился на порту ${BROWSER_PORT}: ${lastError?.message || "таймаут"}`);
  }

  observeExit() {
    if (this.monitoring || !this.ctx.container?.running) return;
    this.monitoring = this.ctx.container.monitor()
      .then(() => console.log("NEXUS browser container exited"))
      .catch((error) => console.error("NEXUS browser container failed", error.message))
      .finally(() => { this.monitoring = undefined; });
    this.ctx.waitUntil(this.monitoring);
  }

  async closeSession() {
    try {
      if (this.ctx.container?.running) await this.ctx.container.destroy("NEXUS session closed");
    } catch (error) {
      console.warn("NEXUS container cleanup warning", error.message);
    }
    await this.ctx.storage.delete("session");
    await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const session = await this.ctx.storage.get("session");
    if (session && session.expiresAt <= Date.now()) await this.closeSession();
  }
}
