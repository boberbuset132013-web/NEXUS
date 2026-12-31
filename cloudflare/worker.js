import { DurableObject } from "cloudflare:workers";

/* ============ КОНСТАНТЫ ============ */
const INTERNAL_HEADER = "x-nexus-internal";
const AUTH_COOKIE = "nexus_auth";
const AUTH_TTL_MS = 30 * 24 * 3600 * 1000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const GUEST_COOKIE = "nexus_guest";
const GUEST_TTL_SECONDS = 31536000;
const ST_COOKIE = "nexus_st_";
const ST_COOKIE_MAXAGE = 30 * 24 * 3600;

const CSP = [
  "default-src 'self'", "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https:", "img-src 'self' data: https:",
  "font-src 'self' data: https:", "connect-src 'self'", "media-src 'self' data:",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'",
  "frame-src 'self'", "frame-ancestors 'self'", "upgrade-insecure-requests",
].join("; ");

const DENY_PATH = /^\/(\.git|\.env|\.aws|node_modules|wrangler|package(-lock)?\.json|server\/src)/i;

/* 1 сессия на всех тарифах. Разница — время, кастомизация, прокси, выбор сервера. */
const PUBLIC_PLANS = [
  {
    key: "free", name: "Free", priceRub: 0, adFree: false,
    limits: { maxSessions: 1, sessionMinutes: 60, idleMinutes: 20, resolution: "1280x800" },
    perks: { customization: false, proxy: false, serverChoice: false, pool: "free" },
    features: [
      "1 изолированная сессия", "60 минут работы", "Пауза 20 минут — автозавершение",
      "Разрешение 1280×800", "Автовыбор свободного сервера", "Полное удаление данных после сессии",
    ],
  },
  {
    key: "pro", name: "Pro", priceRub: 200, adFree: true,
    limits: { maxSessions: 1, sessionMinutes: 360, idleMinutes: 60, resolution: "1600x900" },
    perks: { customization: true, proxy: true, serverChoice: true, pool: "paid" },
    features: [
      "1 сессия без рекламы", "6 часов работы", "Пауза 60 минут — автозавершение",
      "Разрешение до 1600×900", "Полная кастомизация интерфейса", "Свой прокси для сессии",
      "Ручной выбор сервера", "Расширенный пул серверов",
    ],
  },
  {
    key: "proplus", name: "Plus", priceRub: 399, adFree: true,
    limits: { maxSessions: 1, sessionMinutes: 720, idleMinutes: 120, resolution: "1920x1080" },
    perks: { customization: true, proxy: true, serverChoice: true, pool: "paid" },
    features: [
      "1 сессия без рекламы", "12 часов работы", "Пауза 120 минут — автозавершение",
      "Разрешение до 1920×1080", "Полная кастомизация интерфейса", "Свой прокси для сессии",
      "Ручной выбор сервера", "Все серверы + приоритет при загрузке",
    ],
  },
];

const RESOLUTIONS = { free: [[1280, 800]], pro: [[1280, 800], [1600, 900]], proplus: [[1280, 800], [1600, 900], [1920, 1080]] };

/* ============ УТИЛИТЫ ============ */
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status, headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

function secure(res) {
  const h = new Headers(res.headers);
  h.set("X-Content-Type-Options", "nosniff");
  h.set("X-Frame-Options", "SAMEORIGIN");
  h.set("Referrer-Policy", "strict-origin-when-cross-origin");
  h.set("Permissions-Policy", "geolocation=(), microphone=(), camera=(), payment=(), usb=()");
  h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  h.set("Content-Security-Policy", CSP);
  h.delete("x-powered-by");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

function randomHex(bytes = 16) {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return Array.from(b, (v) => v.toString(16).padStart(2, "0")).join("");
}

async function hashText(v) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

function isInternal(r) { return r.headers.get(INTERNAL_HEADER) === "1"; }

function getCookie(request, name) {
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const t = part.trim(), i = t.indexOf("=");
    if (i > 0 && t.slice(0, i) === name) return t.slice(i + 1);
  }
  return null;
}
const cookieValue = getCookie;

function fixedTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function sameOrigin(request, url) {
  const o = request.headers.get("origin");
  if (o && o === url.origin) return true;
  if (request.headers.get("x-nexus-origin") === url.origin) return true;
  if (request.headers.get("sec-fetch-site") === "same-origin") return true;
  const r = request.headers.get("referer") || "";
  return r === url.origin || r.startsWith(url.origin + "/");
}

function clientIp(r) { return r.headers.get("cf-connecting-ip") || "unknown"; }

async function internalSessionRequest(stub, path, body) {
  return stub.fetch(`https://nexus-internal.invalid${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { [INTERNAL_HEADER]: "1", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function managerRequest(env, path, body) {
  return internalSessionRequest(env.SESSION_MANAGER.get(env.SESSION_MANAGER.idFromName("global")), path, body);
}

async function rateLimit(env, bucket, key, limit, windowMs) {
  const r = await managerRequest(env, "/rl", { bucket, key: String(key || "anon"), limit, windowMs });
  return r.json().catch(() => ({ ok: true }));
}

function tooMany(retry) {
  return json({ error: "Слишком много запросов. Подождите немного." }, 429, { "retry-after": String(retry || 30) });
}

async function pkceChallenge(v) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  return btoa(Array.from(new Uint8Array(d), (b) => String.fromCharCode(b)).join(""))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function accountCookie(token, maxAge) {
  return `${AUTH_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function clearAuthCookies() {
  const e = "Expires=Thu, 01 Jan 1970 00:00:00 GMT";
  return [
    `${AUTH_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0; ${e}`,
    `${AUTH_COOKIE}=; Path=/; Max-Age=0; ${e}`,
  ];
}

function stCookie(sid, token, maxAge) {
  return `${ST_COOKIE}${sid}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function oauthStateCookie(p, s) {
  return `nexus_oauth_${p}=${s}; Path=/auth/${p}/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
}
function clearOAuthStateCookie(p) {
  return `nexus_oauth_${p}=; Path=/auth/${p}/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

function safeNavUrl(raw) {
  let s = String(raw || "").trim();
  if (!s || s.length > 2000) return null;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) s = "https://" + s;
  let u; try { u = new URL(s); } catch { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return null;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return null;
  if (host === "metadata" || host === "metadata.google.internal") return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const p = host.split(".").map(Number);
    if (p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    if ([0, 10, 127].includes(p[0])) return null;
    if (p[0] === 169 && p[1] === 254) return null;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return null;
    if (p[0] === 192 && p[1] === 168) return null;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return null;
    if (p[0] >= 224) return null;
  }
  if (host.includes(":") && (host === "::" || host === "::1" || /^(fe80|fc|fd|ff)/i.test(host))) return null;
  return u.toString();
}

function safeProxy(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  const m = s.match(/^(?:(https?|socks5):\/\/)?([^:\s]+):(\d{2,5})(?::([^:\s]+):(.+))?$/i);
  if (!m) return null;
  const port = Number(m[3]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  const host = m[2].toLowerCase();
  if (host === "localhost" || host.startsWith("127.") || host.startsWith("10.") || host.startsWith("192.168.")) return null;
  return { server: `${(m[1] || "http").toLowerCase()}://${host}:${port}`, username: m[4] || "", password: m[5] || "" };
}

/* ============ ПУЛ СЕРВЕРОВ ============ */
function parseNodes(raw, tier, env) {
  const out = [];
  for (const chunk of String(raw || "").split(/[,\n]/)) {
    const s = chunk.trim();
    if (!s) continue;
    const [urlPart, tokenPart, labelPart] = s.split("|").map((x) => (x || "").trim());
    const url = (urlPart || "").replace(/\/$/, "");
    if (!/^https:\/\//i.test(url)) continue;
    let label = labelPart;
    if (!label) {
      try { label = new URL(url).hostname.split(".")[0].replace(/-/g, " "); } catch { label = "сервер"; }
    }
    out.push({ id: "", url, token: tokenPart || env.BROWSER_NODE_TOKEN || "", label, tier });
  }
  return out;
}

async function nodePool(env) {
  const free = parseNodes(env.BROWSER_NODES_FREE || env.BROWSER_NODE_URL || "", "free", env);
  const paid = parseNodes(env.BROWSER_NODES_PAID || "", "paid", env);
  const all = [...free, ...paid];
  const seen = new Set();
  const uniq = [];
  for (const n of all) {
    if (seen.has(n.url)) continue;
    seen.add(n.url);
    n.id = (await hashText(n.url)).slice(0, 8);
    uniq.push(n);
  }
  return uniq;
}

function planOf(user, now) {
  const sub = user?.subscription || {};
  const active = sub.status === "active" && (!sub.expiresAt || sub.expiresAt > now);
  const raw = active ? String(sub.plan || "free") : "free";
  const key = raw === "pro_plus" ? "proplus" : raw;
  return PUBLIC_PLANS.find((p) => p.key === key) || PUBLIC_PLANS[0];
}

function publicAccount(user) {
  const subscription = { ...(user.subscription || {}) };
  if (subscription.status === "active" && subscription.expiresAt && subscription.expiresAt <= Date.now()) subscription.status = "expired";
  const effectivePlan = subscription.status === "active" ? (subscription.plan || "free") : "free";
  return {
    id: user.id, name: user.name || "Пользователь NEXUS", email: user.email || null,
    avatarUrl: user.avatarUrl || null, provider: user.provider, createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt, lastSeenAt: user.lastSeenAt || user.lastLoginAt,
    loginCount: user.loginCount || 0, subscription, effectivePlan,
    purchases: Array.isArray(user.purchases) ? user.purchases : [],
  };
}

async function getSignedInAccount(request, env) {
  const token = cookieValue(request, AUTH_COOKIE);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const r = await managerRequest(env, "/account/me", { tokenHash: await hashText(token) });
  if (!r.ok) return null;
  return (await r.json()).account || null;
}

async function ownerIdFor(request, env) {
  const a = await getSignedInAccount(request, env);
  if (a) return a.id;
  const g = cookieValue(request, GUEST_COOKIE);
  return /^[a-f0-9]{32}$/.test(g || "") ? "guest:" + g : null;
}

/* ============ OAUTH ============ */
async function startOAuth(request, env, provider) {
  const rl = await rateLimit(env, "oauth", clientIp(request), 12, 600000);
  if (!rl.ok) return tooMany(rl.retry);
  const clientId = provider === "google" ? env.GOOGLE_CLIENT_ID : env.GITHUB_CLIENT_ID;
  if (!clientId) return json({ error: `Вход через ${provider} ещё не настроен.` }, 503);

  const state = randomHex(32), codeVerifier = randomHex(32);
  const saved = await managerRequest(env, "/oauth/state", {
    provider, state, codeVerifier, expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
  });
  if (!saved.ok) return json({ error: "Не удалось начать вход." }, 503);

  const callback = new URL(request.url).origin + `/auth/${provider}/callback`;
  const a = new URL(provider === "google"
    ? "https://accounts.google.com/o/oauth2/v2/auth"
    : "https://github.com/login/oauth/authorize");
  a.searchParams.set("client_id", clientId);
  a.searchParams.set("redirect_uri", callback);
  a.searchParams.set("response_type", "code");
  a.searchParams.set("state", state);
  a.searchParams.set("code_challenge", await pkceChallenge(codeVerifier));
  a.searchParams.set("code_challenge_method", "S256");
  a.searchParams.set("scope", provider === "google" ? "openid email profile" : "read:user user:email");
  if (provider === "google") a.searchParams.set("prompt", "select_account");

  return new Response(null, {
    status: 302,
    headers: { location: a.toString(), "set-cookie": oauthStateCookie(provider, state), "cache-control": "no-store" },
  });
}

async function completeOAuth(request, env, provider) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") || "";
  const cookieState = cookieValue(request, `nexus_oauth_${provider}`);
  const clear = clearOAuthStateCookie(provider);
  const fail = (msg) => new Response(null, {
    status: 302,
    headers: { location: "/?auth_error=" + encodeURIComponent(msg), "set-cookie": clear, "cache-control": "no-store" },
  });

  if (!state || !cookieState || !fixedTimeEqual(state, cookieState) || !/^[a-f0-9]{64}$/.test(state)) {
    return fail("Проверка входа не пройдена. Попробуйте ещё раз.");
  }
  if (url.searchParams.get("error")) return fail("Вход отменён.");

  try {
    const code = url.searchParams.get("code");
    if (!code) throw new Error("Провайдер не вернул код входа.");
    const callback = url.origin + `/auth/${provider}/callback`;
    const sr = await managerRequest(env, "/oauth/inspect", { state, provider });
    if (!sr.ok) throw new Error("Проверка входа истекла. Повторите.");
    const codeVerifier = (await sr.json()).codeVerifier;
    if (typeof codeVerifier !== "string" || codeVerifier.length < 43) throw new Error("Не удалось подтвердить вход.");

    let profile;
    if (provider === "google") {
      if (!env.GOOGLE_CLIENT_SECRET) throw new Error("Не настроен Google Client Secret.");
      const tr = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: callback, grant_type: "authorization_code", code_verifier: codeVerifier,
        }), signal: AbortSignal.timeout(10000),
      });
      const td = await tr.json();
      if (!tr.ok || !td.access_token) throw new Error("Google не подтвердил вход.");
      const ur = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { authorization: "Bearer " + td.access_token }, signal: AbortSignal.timeout(10000),
      });
      profile = await ur.json();
      if (!ur.ok || !profile.sub || profile.email_verified !== true) throw new Error("Не удалось подтвердить Google-аккаунт.");
      profile = { id: String(profile.sub), name: profile.name || profile.email, email: profile.email, avatarUrl: profile.picture || null };
    } else {
      if (!env.GITHUB_CLIENT_SECRET) throw new Error("Не настроен GitHub Client Secret.");
      const tr = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST", headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET,
          code, redirect_uri: callback, code_verifier: codeVerifier,
        }), signal: AbortSignal.timeout(10000),
      });
      const td = await tr.json();
      if (!tr.ok || !td.access_token) throw new Error("GitHub не подтвердил вход.");
      const h = {
        authorization: "Bearer " + td.access_token, accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28", "user-agent": "NEXUS",
      };
      const ur = await fetch("https://api.github.com/user", { headers: h, signal: AbortSignal.timeout(10000) });
      const p = await ur.json();
      if (!ur.ok || !p.id) throw new Error("Не удалось получить GitHub-профиль.");
      let email = p.email || null;
      if (!email) {
        const er = await fetch("https://api.github.com/user/emails", { headers: h, signal: AbortSignal.timeout(10000) });
        if (er.ok) {
          const list = await er.json();
          const v = Array.isArray(list) ? list.find((i) => i.primary && i.verified) : null;
          email = v ? v.email : null;
        }
      }
      profile = { id: String(p.id), name: p.name || p.login || email, email, avatarUrl: p.avatar_url || null };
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
      authTokenHash: await hashText(authToken), authExpiresAt: Date.now() + AUTH_TTL_MS,
    });
    if (!saved.ok) throw new Error("Не удалось сохранить аккаунт.");

    const headers = new Headers({ location: "/", "cache-control": "no-store" });
    headers.append("set-cookie", clear);
    headers.append("set-cookie", accountCookie(authToken, Math.floor(AUTH_TTL_MS / 1000)));
    return new Response(null, { status: 302, headers });
  } catch (e) {
    console.error("OAuth", provider, e.message);
    return fail(e.message || "Ошибка входа.");
  }
}

/* ============ КЛИЕНТСКИЙ GUARD + КНОПКА «ЧТО МЫ СОБИРАЕМ» ============ */
const GUARD_JS = `(function(){
'use strict';
if(window.__NX_GUARD__)return;window.__NX_GUARD__=true;

try{if(window.top!==window.self){var s=false;try{s=window.top.location.origin===location.origin}catch(e){}
if(!s){document.documentElement.innerHTML='<body style="font-family:sans-serif;padding:40px;text-align:center"><h2>Откройте сайт напрямую</h2><p><a href="'+location.origin+'">'+location.host+'</a></p></body>';return}}}catch(e){}

var SS_SID='nx_sid',SS_TOK='nx_tok';
function sg(k){try{return sessionStorage.getItem(k)}catch(e){return null}}
function sst(k,v){try{sessionStorage.setItem(k,v)}catch(e){}}
var p=new URLSearchParams(location.search),sid=p.get('sid'),tok=p.get('token');
var isB=/\\/browser\\.html$/.test(location.pathname);
if(isB&&sid&&/^[a-f0-9]{12}$/.test(sid)){
  if(tok&&/^[a-f0-9]{48}$/.test(tok)){sst(SS_SID,sid);sst(SS_TOK,tok)}
  else if(sg(SS_SID)===sid&&sg(SS_TOK)){p.set('token',sg(SS_TOK));try{history.replaceState({},'',location.pathname+'?'+p.toString())}catch(e){}}
}
var of=window.fetch;
window.fetch=function(i,init){
 try{
  var u=typeof i==='string'?i:(i&&i.url)||'';init=init||{};
  var m=String(init.method||(i&&i.method)||'GET').toUpperCase();
  var h=new Headers(init.headers||(i&&i.headers)||{});
  if(/\\/api\\/session\\/[a-f0-9]{12}/.test(u)){var t=sg(SS_TOK);if(t&&!h.has('x-nexus-session-token'))h.set('x-nexus-session-token',t)}
  var loc=u.charAt(0)==='/'||u.indexOf(location.origin)===0;
  if(loc&&m!=='GET'&&m!=='HEAD'&&!h.has('x-nexus-origin'))h.set('x-nexus-origin',location.origin);
  init.headers=h;if(!init.credentials)init.credentials='same-origin';
  return of(i,init);
 }catch(e){return of(i,init)}
};

var CSS='#nx-info-btn{position:fixed;left:14px;bottom:14px;z-index:2147483000;display:flex;align-items:center;gap:8px;'+
'padding:10px 15px;border:1px solid #2b3a4d;border-radius:999px;background:linear-gradient(135deg,#141d2b,#1d1630);'+
'color:#dbe6f3;font:600 13px/1 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;cursor:pointer;'+
'box-shadow:0 8px 26px rgba(0,0,0,.45)}#nx-info-btn:hover{border-color:#4f7cff;color:#fff}'+
'#nx-info-btn i{width:8px;height:8px;border-radius:50%;background:#3ddc84;box-shadow:0 0 9px #3ddc84;display:block}'+
'#nx-info-sc{position:fixed;inset:0;z-index:2147483001;background:rgba(4,8,13,.78);backdrop-filter:blur(6px);display:none}'+
'#nx-info-sc.on{display:block}#nx-info-pn{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);'+
'width:min(660px,calc(100vw - 28px));max-height:min(84vh,760px);overflow-y:auto;background:#0d141d;'+
'border:1px solid #24303f;border-radius:18px;padding:24px;color:#dbe6f3;'+
'font:15px/1.65 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;box-shadow:0 30px 80px rgba(0,0,0,.6)}'+
'#nx-info-pn::-webkit-scrollbar{width:10px}#nx-info-pn::-webkit-scrollbar-track{background:#0a1017;border-radius:10px}'+
'#nx-info-pn::-webkit-scrollbar-thumb{background:linear-gradient(#4f7cff,#a855f7);border-radius:10px;border:2px solid #0a1017}'+
'#nx-info-pn h3{margin:0 0 4px;font-size:21px;color:#fff}#nx-info-pn h4{margin:20px 0 7px;font-size:15px;color:#9ecbff;'+
'text-transform:uppercase;letter-spacing:.06em}#nx-info-pn ul{margin:0;padding-left:20px}#nx-info-pn li{margin:5px 0;color:#c3cdd8}'+
'#nx-info-pn .sub{color:#8b98a5;font-size:13px;margin-bottom:16px}'+
'#nx-info-pn .row{background:#111a25;border:1px solid #22303f;border-left:3px solid #3ddc84;border-radius:11px;padding:12px 14px;margin:14px 0}'+
'#nx-info-pn .lk{display:flex;flex-wrap:wrap;gap:9px;margin-top:20px;padding-top:16px;border-top:1px solid #1c2530}'+
'#nx-info-pn .lk a{padding:8px 13px;background:#131b24;border:1px solid #22303f;border-radius:9px;color:#7aa2f7;text-decoration:none;font-size:13px}'+
'#nx-info-x{position:sticky;top:0;float:right;width:32px;height:32px;border-radius:9px;border:1px solid #2b3a4d;'+
'background:#131b24;color:#dbe6f3;font-size:17px;cursor:pointer;line-height:1}#nx-info-x:hover{border-color:#f85149;color:#fff}';
var st=document.createElement('style');st.textContent=CSS;document.head.appendChild(st);

var btn=document.createElement('button');btn.id='nx-info-btn';btn.type='button';
btn.innerHTML='<i></i>Что мы собираем';btn.setAttribute('aria-haspopup','dialog');
var sc=document.createElement('div');sc.id='nx-info-sc';
sc.innerHTML='<div id="nx-info-pn" role="dialog" aria-modal="true" aria-label="Какие данные обрабатывает NEXUS">'+
'<button id="nx-info-x" type="button" aria-label="Закрыть">\\u2715</button>'+
'<h3>Какие данные обрабатывает NEXUS</h3><div class="sub">Коротко и по делу. Полный текст — в политике конфиденциальности.</div>'+
'<h4>При входе через Google или GitHub</h4><ul>'+
'<li>Имя профиля</li><li>Адрес email</li><li>Ссылка на аватар</li><li>Технический ID аккаунта у провайдера</li></ul>'+
'<div class="row">Пароли мы не получаем и не храним — их проверяет сам Google или GitHub. Доступ можно отозвать в настройках провайдера.</div>'+
'<h4>Без входа</h4><ul><li>Случайный анонимный ID в cookie — только чтобы ограничить число сессий</li></ul>'+
'<h4>Технические данные</h4><ul>'+
'<li>IP-адрес — хранится только необратимый хеш SHA-256, до 1 часа, для защиты от перегрузки</li>'+
'<li>Время запроса и код ответа — для поиска сбоев</li></ul>'+
'<h4>Внутри браузерной сессии</h4><ul>'+
'<li>Адреса открываемых страниц и кадры изображения — передаются вам в реальном времени</li>'+
'<li>Клики и нажатия клавиш — передаются в удалённый браузер</li>'+
'<li>Сессия выполняется на сервере, кадры идут в оперативную память и на диск не пишутся</li></ul>'+
'<div class="row"><b>После завершения сессии всё уничтожается.</b> Закрывается изолированный контекст браузера вместе с его cookie, кешем, историей и формами. Запись о сессии и её токен удаляются на сервере, ссылка перестаёт работать навсегда. Восстановить содержимое завершённой сессии нельзя — оно нигде не сохраняется.</div>'+
'<h4>Чего мы не делаем</h4><ul>'+
'<li>Не храним пароли и данные карт — платёжная система не подключена, деньги не списываются</li>'+
'<li>Не подключаем рекламные трекеры и стороннюю аналитику</li>'+
'<li>Не запрашиваем геолокацию, камеру и микрофон — доступ запрещён политикой браузера</li>'+
'<li>Не продаём и не передаём данные рекламным сетям</li></ul>'+
'<div class="lk"><a href="/privacy.html">Политика конфиденциальности</a><a href="/terms.html">Условия использования</a><a href="/contact.html">Контакты</a></div></div>';
function mount(){document.body.appendChild(btn);document.body.appendChild(sc);
 var pn=sc.querySelector('#nx-info-pn');
 btn.onclick=function(){sc.classList.add('on');pn.scrollTop=0};
 sc.querySelector('#nx-info-x').onclick=function(){sc.classList.remove('on')};
 sc.onclick=function(e){if(e.target===sc)sc.classList.remove('on')};
 document.addEventListener('keydown',function(e){if(e.key==='Escape')sc.classList.remove('on')});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();

window.addEventListener('load',function(){setTimeout(function(){try{
 var q=new URLSearchParams(location.search);
 if(q.has('token')){q.delete('token');history.replaceState({},'',location.pathname+(q.toString()?'?'+q.toString():''))}
}catch(e){}},2500)});

function truth(){of('/api/me',{credentials:'same-origin',cache:'no-store'})
 .then(function(r){return r.ok?r.json():null}).then(function(d){if(!d)return;
  try{localStorage.removeItem('nexus-demo-plan');localStorage.removeItem('nexus-purchases');
   if(!d.authenticated)localStorage.removeItem('nx_me')}catch(e){}
  if(!d.authenticated&&/\\/account\\.html$/.test(location.pathname))location.replace('/');
 }).catch(function(){})}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',truth,{once:true});else truth();
})();`;

const SITE_DESC = "NEXUS — сервис удалённого браузера Chromium. Изолированная сессия на сервере, вход через Google или GitHub, полное уничтожение данных после завершения.";

class HeadInjector {
  element(el) {
    el.append('<meta name="description" content="' + SITE_DESC + '">', { html: true });
    el.append('<meta name="author" content="NEXUS">', { html: true });
    el.append('<meta property="og:site_name" content="NEXUS">', { html: true });
    el.append('<meta property="og:type" content="website">', { html: true });
    el.append('<script src="/js/guard.js"></script>', { html: true });
  }
}

const FOOTER_HTML = '<div style="border-top:1px solid #1c2530;margin-top:48px;padding:22px 20px 34px;text-align:center;font:14px/1.7 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;color:#8b98a5">'
  + '<div style="display:flex;flex-wrap:wrap;gap:8px 18px;justify-content:center;margin-bottom:10px">'
  + '<a href="/privacy.html" style="color:#7aa2f7;text-decoration:none">Политика конфиденциальности</a>'
  + '<a href="/terms.html" style="color:#7aa2f7;text-decoration:none">Условия использования</a>'
  + '<a href="/contact.html" style="color:#7aa2f7;text-decoration:none">Контакты и поддержка</a>'
  + '</div><div>© 2026 NEXUS · Сервис удалённого браузера · Данные сессии уничтожаются при завершении</div></div>';

class FooterInjector { element(el) { el.append(FOOTER_HTML, { html: true }); } }
class WarnRemover { element(el) { el.remove(); } }

const WORD_FIXES = [
  [/\bпрототипами\b/gi, "сервисами"], [/\bпрототипам\b/gi, "сервисам"],
  [/\bпрототипах\b/gi, "сервисах"], [/\bпрототипов\b/gi, "сервисов"],
  [/\bпрототипом\b/gi, "сервисом"], [/\bпрототипе\b/gi, "сервисе"],
  [/\bпрототипа\b/gi, "сервиса"], [/\bпрототипу\b/gi, "сервису"],
  [/\bпрототипы\b/gi, "сервисы"], [/\bпрототип\b/gi, "сервис"],
  [/\bprototypes\b/gi, "services"], [/\bprototype\b/gi, "service"],
];
class TextCleaner {
  text(chunk) {
    let t = chunk.text;
    for (const [re, rep] of WORD_FIXES) t = t.replace(re, rep);
    chunk.replace(t, { html: false });
    if (chunk.lastInTextNode) chunk.remove();
  }
}

/* ============ ГЛАВНЫЙ ОБРАБОТЧИК ============ */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const run = async () => {
      if (DENY_PATH.test(url.pathname) || url.pathname.includes("..")) return new Response("Not found", { status: 404 });

      if (url.pathname === "/robots.txt" && request.method === "GET") {
        return new Response("User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /auth/\nDisallow: /browser.html\nDisallow: /account.html\n\nSitemap: " + url.origin + "/sitemap.xml\n",
          { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
      }
      if (url.pathname === "/sitemap.xml" && request.method === "GET") {
        const pages = ["/", "/privacy.html", "/terms.html", "/contact.html"];
        const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
          + pages.map((p) => "  <url><loc>" + url.origin + p + "</loc><priority>" + (p === "/" ? "1.0" : "0.6") + "</priority></url>").join("\n") + "\n</urlset>";
        return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
      }
      if (url.pathname === "/js/guard.js" && request.method === "GET") {
        return new Response(GUARD_JS, { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "public, max-age=300" } });
      }
      if (url.pathname === "/api/health" && request.method === "GET") {
        const pool = await nodePool(env);
        return json({ ok: true, service: "NEXUS", nodes: pool.length }, 200, { "cache-control": "no-store" });
      }

      if ((url.pathname === "/auth/google" || url.pathname === "/auth/google/start") && request.method === "GET") return startOAuth(request, env, "google");
      if ((url.pathname === "/auth/github" || url.pathname === "/auth/github/start") && request.method === "GET") return startOAuth(request, env, "github");
      if (url.pathname === "/auth/google/callback" && request.method === "GET") return completeOAuth(request, env, "google");
      if (url.pathname === "/auth/github/callback" && request.method === "GET") return completeOAuth(request, env, "github");

      if ((url.pathname === "/api/account" || url.pathname === "/api/me") && request.method === "GET") {
        const account = await getSignedInAccount(request, env);
        const guestId = cookieValue(request, GUEST_COOKIE) || randomHex(16);
        const plan = planOf(account, Date.now());
        const user = account ? { ...account, avatar: account.avatarUrl, plan: plan.key, planName: plan.name } : null;
        const headers = { "cache-control": "no-store" };
        if (!cookieValue(request, GUEST_COOKIE)) headers["set-cookie"] = `${GUEST_COOKIE}=${guestId}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${GUEST_TTL_SECONDS}`;
        return json({
          authenticated: Boolean(account), account, user,
          guestId: account ? null : guestId, isGuest: !account,
          plan: plan.key, planName: plan.name, limits: plan.limits, perks: plan.perks,
          resolutions: RESOLUTIONS[plan.key] || RESOLUTIONS.free,
          adFree: plan.adFree, adsEnabled: !plan.adFree,
          oauth: { google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), github: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) },
          billingDemo: false,
        }, 200, headers);
      }

      if (url.pathname === "/api/plans" && request.method === "GET") {
        return json({ plans: PUBLIC_PLANS, billingDemo: false }, 200, { "cache-control": "public, max-age=300" });
      }

      if (url.pathname === "/api/nodes" && request.method === "GET") {
        const account = await getSignedInAccount(request, env);
        const plan = planOf(account, Date.now());
        const r = await managerRequest(env, "/nodes", { tier: plan.perks.pool });
        return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      }

      if (url.pathname === "/api/logout" || url.pathname === "/auth/logout") {
        if (!["GET", "POST"].includes(request.method)) return json({ error: "Метод не поддерживается." }, 405);
        if (request.method === "POST" && !sameOrigin(request, url)) return json({ error: "Недопустимый источник запроса." }, 403);
        const token = cookieValue(request, AUTH_COOKIE);
        if (token && /^[a-f0-9]{64}$/.test(token)) await managerRequest(env, "/account/logout", { tokenHash: await hashText(token) });
        const h = new Headers({ "cache-control": "no-store" });
        clearAuthCookies().forEach((c) => h.append("set-cookie", c));
        if (request.method === "GET") { h.set("location", "/"); return new Response(null, { status: 302, headers: h }); }
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "set-cookie": h.get("set-cookie") } });
      }

      if (url.pathname === "/api/sessions/kill" && request.method === "POST") {
        if (!sameOrigin(request, url)) return json({ error: "Недопустимый источник запроса." }, 403);
        const ownerId = await ownerIdFor(request, env);
        if (!ownerId) return json({ ok: true, killed: 0 });
        const rl = await rateLimit(env, "kill", ownerId, 10, 60000);
        if (!rl.ok) return tooMany(rl.retry);
        const r = await managerRequest(env, "/kill-owner", { ownerId });
        return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      }

      if (url.pathname === "/api/billing/purchase" && request.method === "POST") {
        if (!sameOrigin(request, url)) return json({ error: "Недопустимый источник запроса." }, 403);
        const account = await getSignedInAccount(request, env);
        if (!account) return json({ error: "Войдите, чтобы оформить подписку." }, 401);
        const rl = await rateLimit(env, "bill", account.id, 6, 600000);
        if (!rl.ok) return tooMany(rl.retry);
        const body = await request.json().catch(() => ({}));
        const plan = String(body.plan || "");
        if (!["pro", "proplus"].includes(plan)) return json({ error: "Неизвестный тариф." }, 400);
        return json({ error: "Платёжная система не подключена. Тариф не может быть активирован без оплаты.", plan, activated: false }, 503);
      }

      if (url.pathname === "/api/admin/subscription" && request.method === "POST") {
        const key = request.headers.get("x-nexus-admin-key") || "";
        if (!env.NEXUS_ADMIN_KEY || String(env.NEXUS_ADMIN_KEY).length < 32) return json({ error: "Админ-доступ отключён." }, 403);
        const rl = await rateLimit(env, "admin", clientIp(request), 5, 900000);
        if (!rl.ok) return tooMany(rl.retry);
        if (!fixedTimeEqual(key, String(env.NEXUS_ADMIN_KEY))) return json({ error: "Нет доступа." }, 403);
        const body = await request.json().catch(() => null);
        if (!body) return json({ error: "Некорректный JSON." }, 400);
        const saved = await managerRequest(env, "/admin/subscription", body);
        return new Response(await saved.text(), { status: saved.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      }

      if (url.pathname === "/api/session" && request.method === "POST") {
        if (!sameOrigin(request, url)) return json({ error: "Недопустимый источник запроса." }, 403);
        const pool = await nodePool(env);
        if (!pool.length) return json({ error: "Браузерный узел не настроен. Добавьте BROWSER_NODES_FREE в Cloudflare Worker." }, 503);

        const account = await getSignedInAccount(request, env);
        let guestId = cookieValue(request, GUEST_COOKIE);
        const needGuest = !account && !/^[a-f0-9]{32}$/.test(guestId || "");
        if (needGuest) guestId = randomHex(16);
        const body = await request.json().catch(() => ({}));

        const response = await managerRequest(env, "/create-node", {
          userId: account ? account.id : "guest:" + guestId,
          publicOrigin: url.origin, ip: clientIp(request),
          nodeId: String(body.nodeId || ""), settings: body.settings || {},
        });
        const headers = new Headers(response.headers);
        if (needGuest) headers.append("set-cookie", `${GUEST_COOKIE}=${guestId}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${GUEST_TTL_SECONDS}`);
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
      }

      const m = url.pathname.match(/^\/api\/session\/([a-f0-9]{12})(?:\/(navigate|screenshot|input|settings))?$/);
      if (m) {
        const sessionId = m[1], action = m[2] || "status", method = request.method;
        if (!["GET", "POST", "DELETE"].includes(method)) return json({ error: "Метод не поддерживается." }, 405);
        if (method === "POST" && !sameOrigin(request, url)) return json({ error: "Недопустимый источник запроса." }, 403);

        const headerToken = request.headers.get("x-nexus-session-token") || "";
        const cookieToken = cookieValue(request, ST_COOKIE + sessionId) || "";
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

        const response = await managerRequest(env, "/node-proxy", {
          sessionId, action, method, ownerId, body,
          tokenHash: await hashText(headerToken), cookieTokenHash: await hashText(cookieToken),
        });
        const h = new Headers({
          "content-type": response.headers.get("content-type") || "application/json; charset=utf-8",
          "cache-control": "no-store",
        });
        if (method === "DELETE") h.append("set-cookie", stCookie(sessionId, "", 0));
        return new Response(response.body, { status: response.status, headers: h });
      }

      if (url.pathname.startsWith("/s/")) return json({ error: "Этот режим браузера не используется." }, 410);

      const asset = await env.ASSETS.fetch(request);
      const ct = asset.headers.get("content-type") || "";
      if (ct.includes("text/html") && request.method === "GET") {
        return new HTMLRewriter()
          .on("head", new HeadInjector())
          .on(".box.warn", new WarnRemover())
          .on("body", new FooterInjector())
          .on("body", new TextCleaner())
          .transform(asset);
      }
      return asset;
    };
    try { return secure(await run()); }
    catch (e) { console.error("worker", e && e.message); return secure(json({ error: "Внутренняя ошибка сервера." }, 500, { "cache-control": "no-store" })); }
  },
};

/* ============ SESSION MANAGER ============ */
export class SessionManager extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.rl = new Map(); this.nodeHealth = new Map(); }

  rlCheck(bucket, key, limit, windowMs) {
    const k = bucket + ":" + key, now = Date.now();
    let r = this.rl.get(k);
    if (!r || now - r.start >= windowMs) r = { start: now, n: 0 };
    r.n++; this.rl.set(k, r);
    if (this.rl.size > 5000) for (const [kk, v] of this.rl) if (now - v.start > 3600000) this.rl.delete(kk);
    return r.n > limit ? { ok: false, retry: Math.max(1, Math.ceil((r.start + windowMs - now) / 1000)) } : { ok: true };
  }

  async fetch(request) {
    if (!isInternal(request)) return new Response("Not found", { status: 404 });
    const p = new URL(request.url).pathname;
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    if (p === "/rl") { const b = await request.json().catch(() => ({})); return json(this.rlCheck(String(b.bucket || "x"), String(b.key || "anon"), Number(b.limit) || 60, Number(b.windowMs) || 60000)); }
    if (p === "/nodes") return this.listNodes(request);
    if (p === "/create-node") return this.createNodeSession(request);
    if (p === "/node-proxy") return this.proxyNodeSession(request);
    if (p === "/kill-owner") return this.killOwner(request);
    if (p === "/oauth/state") return this.saveOAuthState(request);
    if (p === "/oauth/inspect") return this.inspectOAuthState(request);
    if (p === "/oauth/complete") return this.completeOAuth(request);
    if (p === "/account/me") return this.getAccount(request);
    if (p === "/account/logout") return this.logout(request);
    if (p === "/admin/subscription") return this.setSubscription(request);
    return new Response("Not found", { status: 404 });
  }

  hdr(node, jsonBody = false) {
    const h = {};
    if (node.token) h.authorization = "Bearer " + node.token;
    if (jsonBody) h["content-type"] = "application/json";
    return h;
  }

  async probe(node) {
    const cached = this.nodeHealth.get(node.id);
    if (cached && Date.now() - cached.at < 20000) return cached;
    let rec = { at: Date.now(), ok: false, busy: false, sessions: 0, capacity: 0 };
    try {
      const r = await fetch(node.url + "/api/health", { headers: this.hdr(node), signal: AbortSignal.timeout(9000) });
      if (r.ok) {
        const d = await r.json().catch(() => ({}));
        rec = { at: Date.now(), ok: true, busy: Boolean(d.busy), sessions: Number(d.sessions) || 0, capacity: Number(d.capacity) || 0, ready: d.chromium_ready !== false };
      }
    } catch {}
    this.nodeHealth.set(node.id, rec);
    return rec;
  }

  async listNodes(request) {
    const body = await request.json().catch(() => ({}));
    const tier = String(body.tier || "free");
    const pool = (await nodePool(this.env)).filter((n) => tier === "paid" || n.tier === "free");
    const out = [];
    for (const n of pool) {
      const h = await this.probe(n);
      out.push({ id: n.id, label: n.label, tier: n.tier, online: h.ok, busy: h.busy, sessions: h.sessions, capacity: h.capacity });
    }
    return json({ nodes: out, canChoose: tier === "paid" });
  }

  wipeNode(node, nodeSessionId) {
    if (!nodeSessionId) return;
    fetch(node.url + "/node/sessions/" + nodeSessionId, { method: "DELETE", headers: this.hdr(node) }).catch(() => {});
  }

  async killOwner(request) {
    const body = await request.json().catch(() => ({}));
    const ownerId = String(body.ownerId || "");
    if (!ownerId) return json({ ok: true, killed: 0 });
    const all = await this.ctx.storage.list({ prefix: "node-session:" });
    let killed = 0;
    for (const [key, item] of all) {
      if (item && item.userId === ownerId) {
        await this.ctx.storage.delete(key); killed++;
        this.wipeNode({ url: item.nodeUrl, token: item.nodeToken }, item.nodeSessionId);
      }
    }
    return json({ ok: true, killed });
  }

  async createNodeSession(request) {
    const body = await request.json().catch(() => ({}));
    const userId = String(body.userId || "");
    if (!userId || userId.length > 160) return json({ error: "Не удалось определить владельца сессии." }, 400);

    const ip = String(body.ip || "unknown"), ipKey = await hashText(ip);
    const rlIp = this.rlCheck("create-ip", ipKey, 8, 60000);
    if (!rlIp.ok) return json({ error: "Слишком много попыток запуска. Подождите минуту." }, 429, { "retry-after": String(rlIp.retry) });
    const rlU = this.rlCheck("create-user", userId, 14, 60000);
    if (!rlU.ok) return json({ error: "Слишком много попыток запуска. Подождите минуту." }, 429, { "retry-after": String(rlU.retry) });

    const now = Date.now();
    const user = userId.startsWith("guest:") ? null : await this.ctx.storage.get("user:" + userId);
    const plan = planOf(user, now);
    const pool = await nodePool(this.env);
    if (!pool.length) return json({ error: "Браузерный узел не настроен." }, 503);

    /* одна сессия на пользователя: старая уничтожается */
    const all = await this.ctx.storage.list({ prefix: "node-session:" });
    let othersAlive = 0;
    for (const [key, item] of all) {
      if (!item) { await this.ctx.storage.delete(key); continue; }
      const node = { url: item.nodeUrl, token: item.nodeToken };
      const expired = item.expiresAt <= now || now - item.lastSeenAt >= item.idleTimeoutMs;
      let alive = false;
      if (!expired) {
        try {
          const pr = await fetch(node.url + "/node/sessions/" + item.nodeSessionId, { headers: this.hdr(node), signal: AbortSignal.timeout(8000) });
          alive = pr.ok;
        } catch { alive = false; }
      }
      if (!alive || item.userId === userId) {
        await this.ctx.storage.delete(key);
        this.wipeNode(node, item.nodeSessionId);
        continue;
      }
      othersAlive++;
    }

    /* выбор пула и порядка узлов */
    let allowed = pool.filter((n) => plan.perks.pool === "paid" || n.tier === "free");
    if (!allowed.length) allowed = pool.filter((n) => n.tier === "free");
    const wanted = String(body.nodeId || "");
    if (wanted && plan.perks.serverChoice) {
      const pick = allowed.find((n) => n.id === wanted);
      if (pick) allowed = [pick, ...allowed.filter((n) => n.id !== wanted)];
    } else if (plan.key === "proplus") {
      allowed = [...allowed.filter((n) => n.tier === "paid"), ...allowed.filter((n) => n.tier === "free")];
    }

    /* настройки под тариф */
    const req = body.settings || {};
    const resList = RESOLUTIONS[plan.key] || RESOLUTIONS.free;
    let [w, h] = resList[resList.length - 1];
    if (typeof req.width === "number" && typeof req.height === "number") {
      if (resList.some(([a, b]) => a === req.width && b === req.height)) { w = req.width; h = req.height; }
    }
    const settings = {
      width: w, height: h,
      quality: Math.min(90, Math.max(30, Number(req.quality) || 55)),
      userAgent: plan.perks.customization && typeof req.userAgent === "string" && req.userAgent.length <= 300 ? req.userAgent : "",
      proxy: null,
    };
    if (plan.perks.proxy && req.proxy) {
      const px = safeProxy(req.proxy);
      if (!px) return json({ error: "Прокси указан неверно. Формат: host:port или host:port:логин:пароль" }, 400);
      settings.proxy = px;
    }

    let created = null, lastErr = "Все серверы заняты. Попробуйте немного позже.";
    for (const node of allowed) {
      const health = await this.probe(node);
      if (!health.ok) { lastErr = "Серверы просыпаются. Повторите через 20–30 секунд."; continue; }
      if (health.busy) { lastErr = "Серверы заняты другими пользователями. Идёт переключение…"; continue; }
      try {
        const r = await fetch(node.url + "/node/sessions", {
          method: "POST", headers: this.hdr(node, true), body: JSON.stringify(settings), signal: AbortSignal.timeout(45000),
        });
        if (r.status === 429) { this.nodeHealth.set(node.id, { at: Date.now(), ok: true, busy: true, sessions: health.sessions, capacity: health.capacity }); lastErr = "Сервер занят, переключаю на другой…"; continue; }
        if (!r.ok) { lastErr = "Сервер вернул ошибку " + r.status + "."; continue; }
        const d = await r.json();
        if (!d || !d.sessionId) { lastErr = "Сервер не вернул сессию."; continue; }
        created = { node, nodeSessionId: String(d.sessionId) };
        this.nodeHealth.set(node.id, { at: Date.now(), ok: true, busy: false, sessions: health.sessions + 1, capacity: health.capacity });
        break;
      } catch { lastErr = "Сервер не ответил, переключаю на другой…"; }
    }

    if (!created) return json({ error: lastErr }, 503);

    const sessionId = randomHex(6), token = randomHex(24);
    const lifetimeMs = plan.limits.sessionMinutes * 60000;
    const record = {
      sessionId, userId, ipKey,
      nodeUrl: created.node.url, nodeToken: created.node.token,
      nodeId: created.node.id, nodeLabel: created.node.label, nodeTier: created.node.tier,
      nodeSessionId: created.nodeSessionId,
      tokenHash: await hashText(token), plan: plan.key,
      createdAt: now, lastSeenAt: now,
      expiresAt: now + lifetimeMs, idleTimeoutMs: plan.limits.idleMinutes * 60000,
      settings,
    };
    await this.ctx.storage.put("node-session:" + sessionId, record);

    const origin = String(body.publicOrigin || "");
    if (!origin.startsWith("https://")) {
      await this.ctx.storage.delete("node-session:" + sessionId);
      this.wipeNode(created.node, created.nodeSessionId);
      return json({ error: "Некорректный адрес сайта." }, 500);
    }

    /* относительная ссылка — работает и при прямом переходе, и через fetch */
    const rel = `/browser.html?sid=${sessionId}&token=${token}`;
    return json({
      sessionId, url: rel, shellUrl: rel, absoluteUrl: origin + rel,
      provider: "nexus-node", mode: "screenshot",
      node: { id: created.node.id, label: created.node.label, tier: created.node.tier },
      plan: plan.key, perks: plan.perks, settings,
      expiresInSec: Math.floor(lifetimeMs / 1000),
      idleTimeoutSec: Math.floor(record.idleTimeoutMs / 1000),
      createdAt: now,
    }, 200, { "set-cookie": stCookie(sessionId, token, ST_COOKIE_MAXAGE), "cache-control": "no-store" });
  }

  async proxyNodeSession(request) {
    const body = await request.json().catch(() => ({}));
    const sid = String(body.sessionId || "");
    if (!/^[a-f0-9]{12}$/.test(sid)) return json({ error: "Некорректный идентификатор сессии." }, 400);

    const rl = this.rlCheck("proxy", sid, 400, 60000);
    if (!rl.ok) return json({ error: "Слишком много запросов к сессии." }, 429, { "retry-after": String(rl.retry) });

    const record = await this.ctx.storage.get("node-session:" + sid);
    if (!record) return json({ error: "Сессия завершена и удалена." }, 404);

    const ok = (h) => /^[a-f0-9]{64}$/.test(h || "") && fixedTimeEqual(h, record.tokenHash);
    const tokenOk = ok(body.tokenHash) || ok(body.cookieTokenHash);
    const ownerOk = Boolean(body.ownerId) && record.userId === body.ownerId;
    if (!tokenOk && !ownerOk) return json({ error: "Нет доступа к сессии." }, 403);

    const node = { url: record.nodeUrl, token: record.nodeToken };
    const now = Date.now();
    if (record.expiresAt <= now || now - record.lastSeenAt >= record.idleTimeoutMs) {
      await this.ctx.storage.delete("node-session:" + sid);
      this.wipeNode(node, record.nodeSessionId);
      return json({ error: "Сессия завершена по времени или простою.", ended: true }, 410);
    }

    const action = String(body.action || "status");
    const routes = { status: "", navigate: "/navigate", screenshot: "/screenshot", input: "/input", settings: "/settings" };
    if (!(action in routes)) return json({ error: "Неизвестная операция." }, 400);

    if (body.method === "DELETE") {
      await this.ctx.storage.delete("node-session:" + sid);
      this.wipeNode(node, record.nodeSessionId);
      return json({ ok: true, wiped: true });
    }

    const user = record.userId.startsWith("guest:") ? null : await this.ctx.storage.get("user:" + record.userId);
    const plan = PUBLIC_PLANS.find((p) => p.key === record.plan) || planOf(user, now);

    let payload = body.body || {};
    if (action === "settings") {
      const resList = RESOLUTIONS[plan.key] || RESOLUTIONS.free;
      const next = { ...record.settings };
      if (typeof payload.quality === "number") next.quality = Math.min(90, Math.max(30, payload.quality));
      if (plan.perks.customization) {
        if (resList.some(([a, b]) => a === payload.width && b === payload.height)) { next.width = payload.width; next.height = payload.height; }
        if (typeof payload.userAgent === "string" && payload.userAgent.length <= 300) next.userAgent = payload.userAgent;
      }
      if (plan.perks.proxy && typeof payload.proxy === "string") {
        if (!payload.proxy.trim()) next.proxy = null;
        else {
          const px = safeProxy(payload.proxy);
          if (!px) return json({ error: "Прокси указан неверно." }, 400);
          next.proxy = px;
        }
      }
      payload = next;
      record.settings = next;
      await this.ctx.storage.put("node-session:" + sid, record);
    }

    const method = action === "status" || action === "screenshot" ? "GET" : "POST";
    let target = node.url + "/node/sessions/" + record.nodeSessionId + routes[action];
    if (action === "screenshot") target += "?q=" + (record.settings.quality || 55);

    try {
      const up = await fetch(target, {
        method, headers: this.hdr(node, method === "POST"),
        ...(method === "POST" ? { body: JSON.stringify(payload) } : {}),
        signal: AbortSignal.timeout(25000),
      });

      if (up.status === 404 || up.status === 410) {
        await this.ctx.storage.delete("node-session:" + sid);
        this.wipeNode(node, record.nodeSessionId);
        return json({ error: "Сессия завершена и удалена.", ended: true }, 410);
      }
      if (!up.ok) return json({ error: "Браузерный узел вернул ошибку " + up.status + "." }, up.status);

      record.lastSeenAt = now;
      await this.ctx.storage.put("node-session:" + sid, record);

      if (action === "status") {
        const d = await up.json().catch(() => ({}));
        return json({
          ...d, sessionId: sid, plan: record.plan, perks: plan.perks,
          node: { id: record.nodeId, label: record.nodeLabel, tier: record.nodeTier },
          settings: record.settings, createdAt: record.createdAt,
          expiresInSec: Math.max(0, Math.floor((record.expiresAt - now) / 1000)),
          idleTimeoutSec: Math.floor(record.idleTimeoutMs / 1000),
          resolutions: RESOLUTIONS[plan.key] || RESOLUTIONS.free,
        }, 200, { "cache-control": "no-store" });
      }
      if (action === "settings") {
        const d = await up.json().catch(() => ({}));
        return json({ ok: true, settings: record.settings, ...d }, 200, { "cache-control": "no-store" });
      }

      return new Response(up.body, {
        status: up.status,
        headers: { "content-type": up.headers.get("content-type") || "application/json", "cache-control": "no-store" },
      });
    } catch {
      return json({ error: "Браузерный узел временно недоступен." }, 502);
    }
  }

  async saveOAuthState(request) {
    const b = await request.json().catch(() => ({}));
    if (!["google", "github"].includes(b.provider) || !/^[a-f0-9]{64}$/.test(b.state || "")) return json({ error: "Некорректное состояние входа." }, 400);
    if (typeof b.codeVerifier !== "string" || b.codeVerifier.length < 43 || b.codeVerifier.length > 128) return json({ error: "Некорректный PKCE." }, 400);
    const now = Date.now();
    for (const [k, v] of await this.ctx.storage.list({ prefix: "oauth:" })) if (!v || v.expiresAt <= now) await this.ctx.storage.delete(k);
    await this.ctx.storage.put("oauth:" + b.state, { provider: b.provider, codeVerifier: b.codeVerifier, expiresAt: Math.min(Number(b.expiresAt) || 0, now + OAUTH_STATE_TTL_MS) });
    return json({ ok: true });
  }

  async inspectOAuthState(request) {
    const b = await request.json().catch(() => ({}));
    if (!/^[a-f0-9]{64}$/.test(b.state || "") || !["google", "github"].includes(b.provider)) return json({ error: "Некорректное состояние входа." }, 400);
    const r = await this.ctx.storage.get("oauth:" + b.state);
    if (!r || r.provider !== b.provider || r.expiresAt <= Date.now()) return json({ error: "Срок проверки входа истёк." }, 403);
    return json({ codeVerifier: r.codeVerifier });
  }

  async completeOAuth(request) {
    const b = await request.json().catch(() => ({}));
    const p = b.profile || {};
    if (!["google", "github"].includes(b.provider) || !/^[a-f0-9]{64}$/.test(b.state || "") ||
        !/^[a-f0-9]{64}$/.test(b.authTokenHash || "") || !/^[a-zA-Z0-9_-]{1,128}$/.test(String(p.id || ""))) {
      return json({ error: "Данные аккаунта некорректны." }, 400);
    }
    const now = Date.now();
    const result = await this.ctx.storage.transaction(async (txn) => {
      const sk = "oauth:" + b.state, sr = await txn.get(sk);
      if (!sr || sr.provider !== b.provider || sr.expiresAt <= now) { await txn.delete(sk); return { error: "Срок проверки входа истёк.", status: 403 }; }
      await txn.delete(sk);
      const userId = b.provider + ":" + String(p.id), uk = "user:" + userId;
      const ex = await txn.get(uk);
      const u = ex || {
        id: userId, provider: b.provider, name: p.name || "Пользователь NEXUS",
        email: p.email || null, avatarUrl: p.avatarUrl || null,
        createdAt: now, lastLoginAt: now, loginCount: 0,
        subscription: { plan: "free", status: "active", startedAt: now, expiresAt: null, features: [], updatedAt: now },
        purchases: [],
      };
      u.name = p.name || u.name; u.email = p.email || u.email || null;
      u.avatarUrl = p.avatarUrl || u.avatarUrl || null;
      u.lastLoginAt = now; u.loginCount = (u.loginCount || 0) + 1;
      for (const [ak, ar] of await txn.list({ prefix: "auth:" })) if (!ar || ar.expiresAt <= now) await txn.delete(ak);
      await txn.put(uk, u);
      await txn.put("auth:" + b.authTokenHash, { userId, createdAt: now, expiresAt: Math.min(Number(b.authExpiresAt) || now + AUTH_TTL_MS, now + AUTH_TTL_MS) });
      return { user: u };
    });
    if (result.error) return json({ error: result.error }, result.status);
    return json({ ok: true, account: publicAccount(result.user) });
  }

  async getAccount(request) {
    const b = await request.json().catch(() => ({}));
    if (!/^[a-f0-9]{64}$/.test(b.tokenHash || "")) return json({ error: "Не авторизован." }, 401);
    const k = "auth:" + b.tokenHash, a = await this.ctx.storage.get(k);
    if (!a || a.expiresAt <= Date.now()) { if (a) await this.ctx.storage.delete(k); return json({ error: "Сессия входа истекла." }, 401); }
    const u = await this.ctx.storage.get("user:" + a.userId);
    if (!u) return json({ error: "Аккаунт не найден." }, 404);
    if (!u.lastSeenAt || Date.now() - u.lastSeenAt > 3600000) { u.lastSeenAt = Date.now(); await this.ctx.storage.put("user:" + a.userId, u); }
    return json({ account: publicAccount(u) });
  }

  async logout(request) {
    const b = await request.json().catch(() => ({}));
    if (b.tokenHash && /^[a-f0-9]{64}$/.test(b.tokenHash)) await this.ctx.storage.delete("auth:" + b.tokenHash);
    return json({ ok: true });
  }

  async setSubscription(request) {
    const b = await request.json().catch(() => ({}));
    const userId = String(b.userId || ""), plan = String(b.plan || ""), status = String(b.status || "active");
    if (!userId || userId.length > 160 || !["free", "pro", "pro_plus", "custom"].includes(plan) || !["active", "cancelled", "expired", "pending"].includes(status)) {
      return json({ error: "Проверьте userId, plan и status." }, 400);
    }
    const u = await this.ctx.storage.get("user:" + userId);
    if (!u) return json({ error: "Пользователь не найден." }, 404);
    const startedAt = b.startedAt == null ? Date.now() : Number(b.startedAt);
    const expiresAt = b.expiresAt == null ? null : Number(b.expiresAt);
    if (!Number.isFinite(startedAt) || (expiresAt !== null && !Number.isFinite(expiresAt))) return json({ error: "Даты в миллисекундах." }, 400);
    u.subscription = {
      plan, status, startedAt, expiresAt,
      features: Array.isArray(b.features) ? b.features.filter((v) => typeof v === "string").slice(0, 50).map((v) => v.slice(0, 80)) : [],
      updatedAt: Date.now(),
    };
    if (Array.isArray(b.purchases)) {
      u.purchases = b.purchases.filter((v) => v && typeof v === "object").slice(0, 100).map((v) => ({
        id: String(v.id || randomHex(8)).slice(0, 80), title: String(v.title || "Покупка NEXUS").slice(0, 120),
        purchasedAt: Number.isFinite(Number(v.purchasedAt)) ? Number(v.purchasedAt) : Date.now(),
        expiresAt: v.expiresAt == null ? null : Number(v.expiresAt),
      }));
    }
    await this.ctx.storage.put("user:" + userId, u);
    return json({ ok: true, account: publicAccount(u) });
  }
}

/* Совместимость со старым binding контейнеров */
export class NexusBrowser extends DurableObject {
  async fetch() { return json({ error: "Контейнерный режим отключён. Используется пул узлов." }, 410); }
}
