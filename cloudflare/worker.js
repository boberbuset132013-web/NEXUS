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

const GLOBAL_MAX_SESSIONS = 15;
const LEFT_GRACE_MS = 5 * 60 * 1000; // 5 минут на возврат после выхода со страницы

const CSP = ["default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline' https:", "img-src 'self' data: https:", "font-src 'self' data: https:", "connect-src 'self'", "media-src 'self' data:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-src 'self'", "frame-ancestors 'self'", "upgrade-insecure-requests"].join("; ");
const DENY_PATH = /^\/(\.git|\.env|\.aws|node_modules|wrangler|package(-lock)?\.json|server\/src)/i;

/* fps: Free 10–25, платные 10–30 (60 включим позже) */
const PUBLIC_PLANS = [
  { key: "free", name: "Free", priceRub: 0, adFree: false,
    limits: { maxSessions: 1, sessionMinutes: 60, idleMinutes: 20, resolution: "1280x800", fpsMin: 10, fpsMax: 25 },
    perks: { customization: false, theme: true, proxy: false, serverChoice: false, pool: "free" },
    features: ["1 изолированная сессия", "60 минут работы", "Пауза 20 минут — автозавершение", "Разрешение 1280×800", "Поток кадров 10–25 fps", "Смена темы оформления", "Своя стартовая страница NEXUS", "Автовыбор свободного сервера", "Полное удаление данных после сессии"] },
  { key: "pro", name: "Pro", priceRub: 200, adFree: true,
    limits: { maxSessions: 1, sessionMinutes: 360, idleMinutes: 60, resolution: "1600x900", fpsMin: 10, fpsMax: 30 },
    perks: { customization: true, theme: true, proxy: true, serverChoice: true, pool: "paid" },
    features: ["1 сессия без рекламы", "6 часов работы", "Пауза 60 минут — автозавершение", "Разрешение до 1600×900", "Поток кадров до 30 fps", "Полная кастомизация интерфейса", "Свой прокси для сессии", "Ручной выбор сервера", "Расширенный пул серверов"] },
  { key: "proplus", name: "Plus", priceRub: 399, adFree: true,
    limits: { maxSessions: 1, sessionMinutes: 720, idleMinutes: 120, resolution: "1920x1080", fpsMin: 10, fpsMax: 30 },
    perks: { customization: true, theme: true, proxy: true, serverChoice: true, pool: "paid" },
    features: ["1 сессия без рекламы", "12 часов работы", "Пауза 120 минут — автозавершение", "Разрешение до 1920×1080", "Поток кадров до 30 fps", "Полная кастомизация интерфейса", "Свой прокси для сессии", "Ручной выбор сервера", "Все серверы + приоритет при загрузке"] },
];
const RESOLUTIONS = { free: [[1280, 800]], pro: [[1280, 800], [1600, 900]], proplus: [[1280, 800], [1600, 900], [1920, 1080]] };

/* ============ УТИЛИТЫ ============ */
function json(d, s = 200, h = {}) { return new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json; charset=utf-8", ...h } }); }
function secure(res) {
  const h = new Headers(res.headers);
  h.set("X-Content-Type-Options", "nosniff"); h.set("X-Frame-Options", "SAMEORIGIN");
  h.set("Referrer-Policy", "strict-origin-when-cross-origin");
  h.set("Permissions-Policy", "geolocation=(), microphone=(), camera=(), payment=(), usb=()");
  h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  h.set("Content-Security-Policy", CSP); h.delete("x-powered-by");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
function randomHex(n = 16) { const b = new Uint8Array(n); crypto.getRandomValues(b); return Array.from(b, (v) => v.toString(16).padStart(2, "0")).join(""); }
async function hashText(v) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)); return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join(""); }
function isInternal(r) { return r.headers.get(INTERNAL_HEADER) === "1"; }
function getCookie(r, name) { for (const p of (r.headers.get("cookie") || "").split(";")) { const t = p.trim(), i = t.indexOf("="); if (i > 0 && t.slice(0, i) === name) return t.slice(i + 1); } return null; }
const cookieValue = getCookie;
function fixedTimeEqual(a, b) { if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
function sameOrigin(r, u) { const o = r.headers.get("origin"); if (o && o === u.origin) return true; if (r.headers.get("x-nexus-origin") === u.origin) return true; if (r.headers.get("sec-fetch-site") === "same-origin") return true; const f = r.headers.get("referer") || ""; return f === u.origin || f.startsWith(u.origin + "/"); }
function clientIp(r) { return r.headers.get("cf-connecting-ip") || "unknown"; }
async function internalSessionRequest(stub, path, body) { return stub.fetch(`https://nexus-internal.invalid${path}`, { method: body === undefined ? "GET" : "POST", headers: { [INTERNAL_HEADER]: "1", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); }
async function managerRequest(env, path, body) { return internalSessionRequest(env.SESSION_MANAGER.get(env.SESSION_MANAGER.idFromName("global")), path, body); }
async function rateLimit(env, b, k, l, w) { const r = await managerRequest(env, "/rl", { bucket: b, key: String(k || "anon"), limit: l, windowMs: w }); return r.json().catch(() => ({ ok: true })); }
function tooMany(t) { return json({ error: "Слишком много запросов. Подождите немного." }, 429, { "retry-after": String(t || 30) }); }
async function pkceChallenge(v) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)); return btoa(Array.from(new Uint8Array(d), (b) => String.fromCharCode(b)).join("")).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, ""); }
function accountCookie(t, m) { return `${AUTH_COOKIE}=${t}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${m}`; }
function clearAuthCookies() { const e = "Expires=Thu, 01 Jan 1970 00:00:00 GMT"; return [`${AUTH_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0; ${e}`, `${AUTH_COOKIE}=; Path=/; Max-Age=0; ${e}`]; }
function stCookie(sid, t, m) { return `${ST_COOKIE}${sid}=${t}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${m}`; }
function oauthStateCookie(p, s) { return `nexus_oauth_${p}=${s}; Path=/auth/${p}/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=600`; }
function clearOAuthStateCookie(p) { return `nexus_oauth_${p}=; Path=/auth/${p}/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=0`; }
function clampFps(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return hi;
  return Math.max(lo, Math.min(hi, n));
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
function parseNodes(raw, tier, env) {
  const out = [];
  for (const chunk of String(raw || "").split(/[,\n]/)) {
    const s = chunk.trim(); if (!s) continue;
    const [u, t, l] = s.split("|").map((x) => (x || "").trim());
    const url = (u || "").replace(/\/$/, "");
    if (!/^https:\/\//i.test(url)) continue;
    let label = l;
    if (!label) { try { label = new URL(url).hostname.split(".")[0].replace(/-/g, " "); } catch { label = "сервер"; } }
    out.push({ id: "", url, token: t || env.BROWSER_NODE_TOKEN || "", label, tier });
  }
  return out;
}
async function nodePool(env) {
  const all = [...parseNodes(env.BROWSER_NODES_FREE || env.BROWSER_NODE_URL || "", "free", env), ...parseNodes(env.BROWSER_NODES_PAID || "", "paid", env)];
  const seen = new Set(), uniq = [];
  for (const n of all) { if (seen.has(n.url)) continue; seen.add(n.url); n.id = (await hashText(n.url)).slice(0, 8); uniq.push(n); }
  return uniq;
}
function planOf(user, now) {
  const sub = user?.subscription || {};
  const active = sub.status === "active" && (!sub.expiresAt || sub.expiresAt > now);
  const raw = active ? String(sub.plan || "free") : "free";
  const key = raw === "pro_plus" ? "proplus" : raw;
  return PUBLIC_PLANS.find((p) => p.key === key) || PUBLIC_PLANS[0];
}
function effectivePerks(plan, env) {
  if (String(env.DEMO_PERKS || "") === "1" && plan.key === "free") {
    return { customization: true, theme: true, proxy: true, serverChoice: true, pool: plan.perks.pool };
  }
  return plan.perks;
}
function publicAccount(u) {
  const subscription = { ...(u.subscription || {}) };
  if (subscription.status === "active" && subscription.expiresAt && subscription.expiresAt <= Date.now()) subscription.status = "expired";
  const effectivePlan = subscription.status === "active" ? (subscription.plan || "free") : "free";
  return { id: u.id, name: u.name || "Пользователь NEXUS", email: u.email || null, avatarUrl: u.avatarUrl || null, provider: u.provider, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt, lastSeenAt: u.lastSeenAt || u.lastLoginAt, loginCount: u.loginCount || 0, subscription, effectivePlan, purchases: Array.isArray(u.purchases) ? u.purchases : [] };
}
async function getSignedInAccount(r, env) {
  const t = cookieValue(r, AUTH_COOKIE);
  if (!t || !/^[a-f0-9]{64}$/.test(t)) return null;
  const res = await managerRequest(env, "/account/me", { tokenHash: await hashText(t) });
  if (!res.ok) return null;
  return (await res.json()).account || null;
}
async function ownerIdFor(r, env) {
  const a = await getSignedInAccount(r, env);
  if (a) return a.id;
  const g = cookieValue(r, GUEST_COOKIE);
  return /^[a-f0-9]{32}$/.test(g || "") ? "guest:" + g : null;
}

/* ============ OAUTH ============ */
async function startOAuth(request, env, provider) {
  const rl = await rateLimit(env, "oauth", clientIp(request), 12, 600000);
  if (!rl.ok) return tooMany(rl.retry);
  const clientId = provider === "google" ? env.GOOGLE_CLIENT_ID : env.GITHUB_CLIENT_ID;
  if (!clientId) return json({ error: `Вход через ${provider} ещё не настроен.` }, 503);
  const state = randomHex(32), codeVerifier = randomHex(32);
  const saved = await managerRequest(env, "/oauth/state", { provider, state, codeVerifier, expiresAt: Date.now() + OAUTH_STATE_TTL_MS });
  if (!saved.ok) return json({ error: "Не удалось начать вход." }, 503);
  const callback = new URL(request.url).origin + `/auth/${provider}/callback`;
  const a = new URL(provider === "google" ? "https://accounts.google.com/o/oauth2/v2/auth" : "https://github.com/login/oauth/authorize");
  a.searchParams.set("client_id", clientId); a.searchParams.set("redirect_uri", callback);
  a.searchParams.set("response_type", "code"); a.searchParams.set("state", state);
  a.searchParams.set("code_challenge", await pkceChallenge(codeVerifier)); a.searchParams.set("code_challenge_method", "S256");
  a.searchParams.set("scope", provider === "google" ? "openid email profile" : "read:user user:email");
  if (provider === "google") a.searchParams.set("prompt", "select_account");
  return new Response(null, { status: 302, headers: { location: a.toString(), "set-cookie": oauthStateCookie(provider, state), "cache-control": "no-store" } });
}
async function completeOAuth(request, env, provider) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") || "";
  const cs = cookieValue(request, `nexus_oauth_${provider}`);
  const clear = clearOAuthStateCookie(provider);
  const fail = (m) => new Response(null, { status: 302, headers: { location: "/?auth_error=" + encodeURIComponent(m), "set-cookie": clear, "cache-control": "no-store" } });
  if (!state || !cs || !fixedTimeEqual(state, cs) || !/^[a-f0-9]{64}$/.test(state)) return fail("Проверка входа не пройдена. Попробуйте ещё раз.");
  if (url.searchParams.get("error")) return fail("Вход отменён.");
  try {
    const code = url.searchParams.get("code");
    if (!code) throw new Error("Провайдер не вернул код входа.");
    const callback = url.origin + `/auth/${provider}/callback`;
    const sr = await managerRequest(env, "/oauth/inspect", { state, provider });
    if (!sr.ok) throw new Error("Проверка входа истекла. Повторите.");
    const cv = (await sr.json()).codeVerifier;
    if (typeof cv !== "string" || cv.length < 43) throw new Error("Не удалось подтвердить вход.");
    let profile;
    if (provider === "google") {
      if (!env.GOOGLE_CLIENT_SECRET) throw new Error("Не настроен Google Client Secret.");
      const tr = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: callback, grant_type: "authorization_code", code_verifier: cv }), signal: AbortSignal.timeout(10000) });
      const td = await tr.json();
      if (!tr.ok || !td.access_token) throw new Error("Google не подтвердил вход.");
      const ur = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: "Bearer " + td.access_token }, signal: AbortSignal.timeout(10000) });
      const p = await ur.json();
      if (!ur.ok || !p.sub || p.email_verified !== true) throw new Error("Не удалось подтвердить Google-аккаунт.");
      profile = { id: String(p.sub), name: p.name || p.email, email: p.email, avatarUrl: p.picture || null };
    } else {
      if (!env.GITHUB_CLIENT_SECRET) throw new Error("Не настроен GitHub Client Secret.");
      const tr = await fetch("https://github.com/login/oauth/access_token", { method: "POST", headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: callback, code_verifier: cv }), signal: AbortSignal.timeout(10000) });
      const td = await tr.json();
      if (!tr.ok || !td.access_token) throw new Error("GitHub не подтвердил вход.");
      const h = { authorization: "Bearer " + td.access_token, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "NEXUS" };
      const ur = await fetch("https://api.github.com/user", { headers: h, signal: AbortSignal.timeout(10000) });
      const p = await ur.json();
      if (!ur.ok || !p.id) throw new Error("Не удалось получить GitHub-профиль.");
      let email = p.email || null;
      if (!email) { const er = await fetch("https://api.github.com/user/emails", { headers: h, signal: AbortSignal.timeout(10000) }); if (er.ok) { const l = await er.json(); const v = Array.isArray(l) ? l.find((i) => i.primary && i.verified) : null; email = v ? v.email : null; } }
      profile = { id: String(p.id), name: p.name || p.login || email, email, avatarUrl: p.avatar_url || null };
    }
    const authToken = randomHex(32);
    const saved = await managerRequest(env, "/oauth/complete", { state, provider, profile: { id: String(profile.id), name: String(profile.name || "Пользователь NEXUS").slice(0, 120), email: profile.email ? String(profile.email).slice(0, 254) : null, avatarUrl: profile.avatarUrl ? String(profile.avatarUrl).slice(0, 1000) : null }, authTokenHash: await hashText(authToken), authExpiresAt: Date.now() + AUTH_TTL_MS });
    if (!saved.ok) throw new Error("Не удалось сохранить аккаунт.");
    const headers = new Headers({ location: "/", "cache-control": "no-store" });
    headers.append("set-cookie", clear);
    headers.append("set-cookie", accountCookie(authToken, Math.floor(AUTH_TTL_MS / 1000)));
    return new Response(null, { status: 302, headers });
  } catch (e) { console.error("OAuth", provider, e.message); return fail(e.message || "Ошибка входа."); }
}

/* ============ GUARD v4 ============ */
const GUARD_JS = `/*nx-guard-v4*/
(function(){
'use strict';
if(window.__NX_GUARD__)return;window.__NX_GUARD__='v4';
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
setTimeout(function(){
  try{
    var r=document.documentElement;
    var isLanding=!!document.querySelector('.hero-content [data-chain]');
    if(isLanding&&r.classList.contains('anim-armed')&&!r.classList.contains('anim-ready')){
      var st=document.createElement('style');
      st.textContent='html.anim-armed [data-anim],html.anim-armed [data-anim] *{opacity:1!important;transform:none!important;animation:none!important;transition:none!important;visibility:visible!important}html.anim-armed .boot-line{display:none!important}html.anim-armed .mockup-tab.inactive{opacity:.55!important}';
      document.head.appendChild(st);
      r.classList.add('anim-ready');
      r.classList.add('nx-fallback');
    }
  }catch(e){}
},2500);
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

/* ============ ГЛАВНЫЙ ОБРАБОТЧИК ============ */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const run = async () => {
      if (DENY_PATH.test(url.pathname) || url.pathname.includes("..")) return new Response("Not found", { status: 404 });
      if (url.pathname === "/robots.txt" && request.method === "GET") return new Response("User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /auth/\nDisallow: /browser.html\nDisallow: /account.html\nDisallow: /start.html\n\nSitemap: " + url.origin + "/sitemap.xml\n", { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
      if (url.pathname === "/sitemap.xml" && request.method === "GET") {
        const pages = ["/", "/privacy.html", "/terms.html", "/contact.html"];
        return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + pages.map((p) => "  <url><loc>" + url.origin + p + "</loc><priority>" + (p === "/" ? "1.0" : "0.6") + "</priority></url>").join("\n") + "\n</urlset>", { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
      }
      if (url.pathname === "/js/guard.js" && request.method === "GET") return new Response(GUARD_JS, { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" } });
      if (url.pathname === "/api/health" && request.method === "GET") return json({ ok: true, service: "NEXUS", nodes: (await nodePool(env)).length, stream: true, globalMaxSessions: GLOBAL_MAX_SESSIONS, guard: "v4" }, 200, { "cache-control": "no-store" });

      if ((url.pathname === "/auth/google" || url.pathname === "/auth/google/start") && request.method === "GET") return startOAuth(request, env, "google");
      if ((url.pathname === "/auth/github" || url.pathname === "/auth/github/start") && request.method === "GET") return startOAuth(request, env, "github");
      if (url.pathname === "/auth/google/callback" && request.method === "GET") return completeOAuth(request, env, "google");
      if (url.pathname === "/auth/github/callback" && request.method === "GET") return completeOAuth(request, env, "github");

      if ((url.pathname === "/api/account" || url.pathname === "/api/me") && request.method === "GET") {
        const account = await getSignedInAccount(request, env);
        const guestId = cookieValue(request, GUEST_COOKIE) || randomHex(16);
        const plan = planOf(account, Date.now());
        const perks = effectivePerks(plan, env);
        const user = account ? { ...account, avatar: account.avatarUrl, plan: plan.key, planName: plan.name } : null;
        const headers = { "cache-control": "no-store" };
        if (!cookieValue(request, GUEST_COOKIE)) headers["set-cookie"] = `${GUEST_COOKIE}=${guestId}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${GUEST_TTL_SECONDS}`;
        return json({ authenticated: Boolean(account), account, user, guestId: account ? null : guestId, isGuest: !account, plan: plan.key, planName: plan.name, limits: plan.limits, perks, resolutions: RESOLUTIONS[plan.key] || RESOLUTIONS.free, fps: { min: plan.limits.fpsMin, max: plan.limits.fpsMax }, adFree: plan.adFree, adsEnabled: !plan.adFree, oauth: { google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), github: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) }, billingDemo: false }, 200, headers);
      }
      if (url.pathname === "/api/plans" && request.method === "GET") return json({ plans: PUBLIC_PLANS, billingDemo: false }, 200, { "cache-control": "public, max-age=300" });
      if (url.pathname === "/api/nodes" && request.method === "GET") {
        const account = await getSignedInAccount(request, env);
        const plan = planOf(account, Date.now());
        const r = await managerRequest(env, "/nodes", { tier: effectivePerks(plan, env).pool });
        return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      }
      if (url.pathname === "/api/logout" || url.pathname === "/auth/logout") {
        if (!["GET", "POST"].includes(request.method)) return json({ error: "Метод не поддерживается." }, 405);
        if (request.method === "POST" && !sameOrigin(request, url)) return json({ error: "Недопустимый источник запроса." }, 403);
        const t = cookieValue(request, AUTH_COOKIE);
        if (t && /^[a-f0-9]{64}$/.test(t)) await managerRequest(env, "/account/logout", { tokenHash: await hashText(t) });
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
        if (!(await nodePool(env)).length) return json({ error: "Браузерный узел не настроен. Добавьте BROWSER_NODES_FREE в Cloudflare Worker." }, 503);
        const account = await getSignedInAccount(request, env);
        let guestId = cookieValue(request, GUEST_COOKIE);
        const needGuest = !account && !/^[a-f0-9]{32}$/.test(guestId || "");
        if (needGuest) guestId = randomHex(16);
        const body = await request.json().catch(() => ({}));
        const response = await managerRequest(env, "/create-node", { userId: account ? account.id : "guest:" + guestId, publicOrigin: url.origin, ip: clientIp(request), nodeId: String(body.nodeId || ""), settings: body.settings || {} });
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
        const response = await managerRequest(env, "/node-proxy", { sessionId, action, method, ownerId, body, query: url.search, tokenHash: await hashText(headerToken), cookieTokenHash: await hashText(cookieToken) });
        const h = new Headers({ "content-type": response.headers.get("content-type") || "application/json; charset=utf-8", "cache-control": "no-store" });
        if (method === "DELETE") h.append("set-cookie", stCookie(sessionId, "", 0));
        return new Response(response.body, { status: response.status, headers: h });
      }

      /* ===== ВЫХОД СО СТРАНИЦЫ: отметка leftAt, авто-завершение через 5 минут ===== */
      const byeM = url.pathname.match(/^\/api\/session\/([a-f0-9]{12})\/bye$/);
      if (byeM && request.method === "POST") {
        if (!sameOrigin(request, url)) return json({ error: "Недопустимый источник запроса." }, 403);
        const headerToken = request.headers.get("x-nexus-session-token") || "";
        const cookieToken = cookieValue(request, ST_COOKIE + byeM[1]) || "";
        const ownerId = await ownerIdFor(request, env);
        const r = await managerRequest(env, "/bye", {
          sessionId: byeM[1], ownerId,
          tokenHash: await hashText(headerToken), cookieTokenHash: await hashText(cookieToken),
        });
        return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      }

      if (url.pathname.startsWith("/s/")) return json({ error: "Этот режим браузера не используется." }, 410);

      /* ===== СТАТИКА: HTML как есть, без кэша ===== */
      const asset = await env.ASSETS.fetch(request);
      const ct = asset.headers.get("content-type") || "";
      if (ct.includes("text/html")) {
        const h = new Headers(asset.headers);
        h.delete("etag");
        h.delete("last-modified");
        h.set("cache-control", "no-store, no-cache, must-revalidate, max-age=0");
        h.set("pragma", "no-cache");
        h.set("expires", "0");
        h.set("cdn-cache-control", "no-store");
        h.set("cloudflare-cdn-cache-control", "no-store");
        h.set("surrogate-control", "no-store");
        h.set("vary", "Accept-Encoding, Cookie");
        return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers: h });
      }
      return asset;
    };
    try { return secure(await run()); }
    catch (e) { console.error("worker", e && e.message); return secure(json({ error: "Внутренняя ошибка сервера." }, 500, { "cache-control": "no-store" })); }
  },
};

/* ============ SESSION MANAGER ============ */
export class SessionManager extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.rl = new Map(); this.nodeHealth = new Map(); this.frameGate = new Map(); }
  rlCheck(b, k, l, w) {
    const key = b + ":" + k, now = Date.now();
    let r = this.rl.get(key);
    if (!r || now - r.start >= w) r = { start: now, n: 0 };
    r.n++; this.rl.set(key, r);
    if (this.rl.size > 5000) for (const [kk, v] of this.rl) if (now - v.start > 3600000) this.rl.delete(kk);
    return r.n > l ? { ok: false, retry: Math.max(1, Math.ceil((r.start + w - now) / 1000)) } : { ok: true };
  }
  async fetch(request) {
    if (!isInternal(request)) return new Response("Not found", { status: 404 });
    const p = new URL(request.url).pathname;
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    if (p === "/rl") { const b = await request.json().catch(() => ({})); return json(this.rlCheck(String(b.bucket || "x"), String(b.key || "anon"), Number(b.limit) || 60, Number(b.windowMs) || 60000)); }
    if (p === "/nodes") return this.listNodes(request);
    if (p === "/create-node") return this.createNodeSession(request);
    if (p === "/node-proxy") return this.proxyNodeSession(request);
    if (p === "/bye") return this.markLeft(request);
    if (p === "/kill-owner") return this.killOwner(request);
    if (p === "/oauth/state") return this.saveOAuthState(request);
    if (p === "/oauth/inspect") return this.inspectOAuthState(request);
    if (p === "/oauth/complete") return this.completeOAuth(request);
    if (p === "/account/me") return this.getAccount(request);
    if (p === "/account/logout") return this.logout(request);
    if (p === "/admin/subscription") return this.setSubscription(request);
    return new Response("Not found", { status: 404 });
  }
  hdr(node, jb = false) { const h = {}; if (node.token) h.authorization = "Bearer " + node.token; if (jb) h["content-type"] = "application/json"; return h; }
  async probe(node) {
    const c = this.nodeHealth.get(node.id);
    if (c && Date.now() - c.at < 20000) return c;
    let rec = { at: Date.now(), ok: false, busy: false, sessions: 0, capacity: 0 };
    try {
      const r = await fetch(node.url + "/api/health", { headers: this.hdr(node), signal: AbortSignal.timeout(9000) });
      if (r.ok) { const d = await r.json().catch(() => ({})); rec = { at: Date.now(), ok: true, busy: Boolean(d.busy), sessions: Number(d.sessions) || 0, capacity: Number(d.capacity) || 0, ready: d.chromium_ready !== false }; }
    } catch {}
    this.nodeHealth.set(node.id, rec);
    return rec;
  }
  async listNodes(request) {
    const body = await request.json().catch(() => ({}));
    const tier = String(body.tier || "free");
    const pool = (await nodePool(this.env)).filter((n) => tier === "paid" || n.tier === "free");
    const out = [];
    for (const n of pool) { const h = await this.probe(n); out.push({ id: n.id, label: n.label, tier: n.tier, online: h.ok, busy: h.busy, sessions: h.sessions, capacity: h.capacity }); }
    return json({ nodes: out, canChoose: tier === "paid" });
  }
  wipeNode(node, id) { if (!id) return; fetch(node.url + "/node/sessions/" + id, { method: "DELETE", headers: this.hdr(node) }).catch(() => {}); }

  async markLeft(request) {
    const b = await request.json().catch(() => ({}));
    const sid = String(b.sessionId || "");
    if (!/^[a-f0-9]{12}$/.test(sid)) return json({ ok: true });
    const record = await this.ctx.storage.get("node-session:" + sid);
    if (!record) return json({ ok: true });
    const ok = (h) => /^[a-f0-9]{64}$/.test(h || "") && fixedTimeEqual(h, record.tokenHash);
    const authed = ok(b.tokenHash) || ok(b.cookieTokenHash) || (Boolean(b.ownerId) && record.userId === b.ownerId);
    if (!authed) return json({ error: "Нет доступа к сессии." }, 403);
    record.leftAt = Date.now();
    await this.ctx.storage.put("node-session:" + sid, record);
    return json({ ok: true, graceSec: Math.floor(LEFT_GRACE_MS / 1000) });
  }

  async killOwner(request) {
    const body = await request.json().catch(() => ({}));
    const ownerId = String(body.ownerId || "");
    if (!ownerId) return json({ ok: true, killed: 0 });
    let killed = 0;
    for (const [key, item] of await this.ctx.storage.list({ prefix: "node-session:" })) {
      if (item && item.userId === ownerId) { await this.ctx.storage.delete(key); killed++; this.frameGate.delete(item.sessionId); this.wipeNode({ url: item.nodeUrl, token: item.nodeToken }, item.nodeSessionId); }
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
    const perks = effectivePerks(plan, this.env);
    const pool = await nodePool(this.env);
    if (!pool.length) return json({ error: "Браузерный узел не настроен." }, 503);

    let othersAlive = 0;
    for (const [key, item] of await this.ctx.storage.list({ prefix: "node-session:" })) {
      if (!item) { await this.ctx.storage.delete(key); continue; }
      const node = { url: item.nodeUrl, token: item.nodeToken };
      const leftLongAgo = Boolean(item.leftAt) && now - item.leftAt > LEFT_GRACE_MS;
      const expired = item.expiresAt <= now || now - item.lastSeenAt >= item.idleTimeoutMs;
      let alive = false;
      if (!expired && !leftLongAgo) { try { const pr = await fetch(node.url + "/node/sessions/" + item.nodeSessionId, { headers: this.hdr(node), signal: AbortSignal.timeout(8000) }); alive = pr.ok; } catch { alive = false; } }
      if (!alive || leftLongAgo || item.userId === userId) {
        await this.ctx.storage.delete(key);
        this.frameGate.delete(item.sessionId);
        this.wipeNode(node, item.nodeSessionId);
        continue;
      }
      othersAlive++;
    }
    if (othersAlive >= GLOBAL_MAX_SESSIONS) return json({ error: "Все сессии заняты. Попробуйте немного позже." }, 503);

    let allowed = pool.filter((n) => perks.pool === "paid" || n.tier === "free");
    if (!allowed.length) allowed = pool.filter((n) => n.tier === "free");
    const wanted = String(body.nodeId || "");
    if (wanted && perks.serverChoice) { const pick = allowed.find((n) => n.id === wanted); if (pick) allowed = [pick, ...allowed.filter((n) => n.id !== wanted)]; }
    else if (plan.key === "proplus") allowed = [...allowed.filter((n) => n.tier === "paid"), ...allowed.filter((n) => n.tier === "free")];

    const req = body.settings || {};
    const resList = RESOLUTIONS[plan.key] || RESOLUTIONS.free;
    let [w, h] = resList[resList.length - 1];
    if (typeof req.width === "number" && typeof req.height === "number" && resList.some(([a, b]) => a === req.width && b === req.height)) { w = req.width; h = req.height; }
    const origin = String(body.publicOrigin || "");
    const startUrl = origin.startsWith("https://") ? origin + "/start.html" : "";
    const fps = clampFps(req.fps, plan.limits.fpsMin, plan.limits.fpsMax);
    const settings = { width: w, height: h, quality: Math.min(90, Math.max(30, Number(req.quality) || 45)), fps, userAgent: perks.customization && typeof req.userAgent === "string" && req.userAgent.length <= 300 ? req.userAgent : "", proxy: null, startUrl };
    if (perks.proxy && req.proxy) {
      const px = safeProxy(req.proxy);
      if (!px) return json({ error: "Прокси указан неверно. Формат: host:port или host:port:логин:пароль" }, 400);
      settings.proxy = px;
    }

    let created = null, lastErr = "Все сессии заняты. Попробуйте немного позже.";
    for (const node of allowed) {
      const health = await this.probe(node);
      if (!health.ok) { lastErr = "Серверы просыпаются. Повторите через 20–30 секунд."; continue; }
      if (health.busy) { lastErr = "Серверы заняты другими пользователями. Идёт переключение…"; continue; }
      try {
        const r = await fetch(node.url + "/node/sessions", { method: "POST", headers: this.hdr(node, true), body: JSON.stringify(settings), signal: AbortSignal.timeout(45000) });
        if (r.status === 429) { this.nodeHealth.set(node.id, { at: Date.now(), ok: true, busy: true, sessions: health.sessions, capacity: health.capacity }); lastErr = "Все сессии заняты. Попробуйте немного позже."; continue; }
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
    const record = { sessionId, userId, ipKey, nodeUrl: created.node.url, nodeToken: created.node.token, nodeId: created.node.id, nodeLabel: created.node.label, nodeTier: created.node.tier, nodeSessionId: created.nodeSessionId, tokenHash: await hashText(token), plan: plan.key, createdAt: now, lastSeenAt: now, persistedAt: now, expiresAt: now + lifetimeMs, idleTimeoutMs: plan.limits.idleMinutes * 60000, fpsMin: plan.limits.fpsMin, fpsMax: plan.limits.fpsMax, fps, leftAt: 0, settings, startUrl };
    await this.ctx.storage.put("node-session:" + sessionId, record);
    if (!origin.startsWith("https://")) {
      await this.ctx.storage.delete("node-session:" + sessionId);
      this.wipeNode(created.node, created.nodeSessionId);
      return json({ error: "Некорректный адрес сайта." }, 500);
    }
    const rel = `/browser.html?sid=${sessionId}&token=${token}`;
    return json({ sessionId, url: rel, shellUrl: rel, absoluteUrl: origin + rel, provider: "nexus-node", mode: "stream", node: { id: created.node.id, label: created.node.label, tier: created.node.tier }, plan: plan.key, perks, settings, startUrl, fps: { min: plan.limits.fpsMin, max: plan.limits.fpsMax, current: fps }, expiresInSec: Math.floor(lifetimeMs / 1000), idleTimeoutSec: Math.floor(record.idleTimeoutMs / 1000), createdAt: now }, 200, { "set-cookie": stCookie(sessionId, token, ST_COOKIE_MAXAGE), "cache-control": "no-store" });
  }
  async proxyNodeSession(request) {
    const body = await request.json().catch(() => ({}));
    const sid = String(body.sessionId || "");
    if (!/^[a-f0-9]{12}$/.test(sid)) return json({ error: "Некорректный идентификатор сессии." }, 400);
    const rl = this.rlCheck("proxy", sid, 2000, 60000);
    if (!rl.ok) return json({ error: "Слишком много запросов к сессии." }, 429, { "retry-after": String(rl.retry) });
    const record = await this.ctx.storage.get("node-session:" + sid);
    if (!record) return json({ error: "Сессия завершена и удалена." }, 404);
    const ok = (h) => /^[a-f0-9]{64}$/.test(h || "") && fixedTimeEqual(h, record.tokenHash);
    const tokenOk = ok(body.tokenHash) || ok(body.cookieTokenHash);
    const ownerOk = Boolean(body.ownerId) && record.userId === body.ownerId;
    if (!tokenOk && !ownerOk) return json({ error: "Нет доступа к сессии." }, 403);
    const node = { url: record.nodeUrl, token: record.nodeToken };
    const now = Date.now();

    if (record.leftAt && now - record.leftAt > LEFT_GRACE_MS) {
      await this.ctx.storage.delete("node-session:" + sid);
      this.frameGate.delete(sid);
      this.wipeNode(node, record.nodeSessionId);
      return json({ error: "Сессия завершена: вкладка была закрыта более 5 минут назад.", ended: true }, 410);
    }
    if (record.expiresAt <= now || now - record.lastSeenAt >= record.idleTimeoutMs) {
      await this.ctx.storage.delete("node-session:" + sid);
      this.frameGate.delete(sid);
      this.wipeNode(node, record.nodeSessionId);
      return json({ error: "Сессия завершена по времени или простою.", ended: true }, 410);
    }

    /* тариф пересчитывается каждый запрос */
    const user = record.userId.startsWith("guest:") ? null : await this.ctx.storage.get("user:" + record.userId);
    const plan = planOf(user, now);
    const perks = effectivePerks(plan, this.env);
    if (plan.key !== record.plan || plan.limits.fpsMax !== record.fpsMax) {
      record.plan = plan.key;
      record.fpsMin = plan.limits.fpsMin;
      record.fpsMax = plan.limits.fpsMax;
      record.idleTimeoutMs = plan.limits.idleMinutes * 60000;
      record.fps = clampFps(record.fps, plan.limits.fpsMin, plan.limits.fpsMax);
      if (!record.leftAt) record.expiresAt = Math.max(record.expiresAt, now + plan.limits.sessionMinutes * 60000);
      await this.ctx.storage.put("node-session:" + sid, record);
    }
    if (record.leftAt) { record.leftAt = 0; await this.ctx.storage.put("node-session:" + sid, record); }

    const action = String(body.action || "status");
    const routes = { status: "", navigate: "/navigate", screenshot: "/screenshot", input: "/input", settings: "/settings" };
    if (!(action in routes)) return json({ error: "Неизвестная операция." }, 400);
    if (body.method === "DELETE") {
      await this.ctx.storage.delete("node-session:" + sid);
      this.frameGate.delete(sid);
      this.wipeNode(node, record.nodeSessionId);
      return json({ ok: true, wiped: true });
    }
    if (action === "screenshot") {
      const gate = this.frameGate.get(sid) || { t: 0, seq: 0 };
      const maxFps = Math.min(record.fps || plan.limits.fpsMax, plan.limits.fpsMax);
      const minInt = Math.floor(1000 / maxFps);
      if (now - gate.t < minInt - 8) return json({ image: null, same: true, seq: gate.seq, url: record.lastUrl || "" }, 200, { "cache-control": "no-store" });
    }

    let payload = body.body || {};
    if (action === "settings") {
      const resList = RESOLUTIONS[plan.key] || RESOLUTIONS.free;
      const next = { ...record.settings };
      if (typeof payload.quality === "number") next.quality = Math.min(90, Math.max(30, payload.quality));
      if (typeof payload.fps === "number") {
        next.fps = clampFps(payload.fps, plan.limits.fpsMin, plan.limits.fpsMax);
        record.fps = next.fps;
      }
      if (perks.customization) {
        if (resList.some(([a, b]) => a === payload.width && b === payload.height)) { next.width = payload.width; next.height = payload.height; }
        if (typeof payload.userAgent === "string" && payload.userAgent.length <= 300) next.userAgent = payload.userAgent;
      }
      if (perks.proxy && typeof payload.proxy === "string") {
        if (!payload.proxy.trim()) next.proxy = null;
        else { const px = safeProxy(payload.proxy); if (!px) return json({ error: "Прокси указан неверно." }, 400); next.proxy = px; }
      }
      payload = next; record.settings = next;
      await this.ctx.storage.put("node-session:" + sid, record);
    }
    const method = action === "status" || action === "screenshot" ? "GET" : "POST";
    let target = node.url + "/node/sessions/" + record.nodeSessionId + routes[action];
    if (action === "screenshot") {
      const q = new URLSearchParams(String(body.query || "").replace(/^\?/, ""));
      target += "?q=" + (record.settings.quality || 45) + "&since=" + encodeURIComponent(q.get("since") || "0") + "&wait=" + encodeURIComponent(q.get("wait") || "1200");
    }
    try {
      const up = await fetch(target, { method, headers: this.hdr(node, method === "POST"), ...(method === "POST" ? { body: JSON.stringify(payload) } : {}), signal: AbortSignal.timeout(30000) });
      if (up.status === 404 || up.status === 410) {
        await this.ctx.storage.delete("node-session:" + sid);
        this.frameGate.delete(sid);
        this.wipeNode(node, record.nodeSessionId);
        return json({ error: "Сессия завершена и удалена.", ended: true }, 410);
      }
      if (!up.ok) return json({ error: "Браузерный узел вернул ошибку " + up.status + "." }, up.status);
      record.lastSeenAt = now;
      if (now - (record.persistedAt || 0) > 15000) { record.persistedAt = now; await this.ctx.storage.put("node-session:" + sid, record); }
      if (action === "status") {
        const d = await up.json().catch(() => ({}));
        return json({ ...d, sessionId: sid, plan: plan.key, perks, node: { id: record.nodeId, label: record.nodeLabel, tier: record.nodeTier }, settings: record.settings, startUrl: record.startUrl || "", createdAt: record.createdAt, fps: { min: plan.limits.fpsMin, max: plan.limits.fpsMax, current: record.fps || plan.limits.fpsMax }, expiresInSec: Math.max(0, Math.floor((record.expiresAt - now) / 1000)), idleTimeoutSec: Math.floor(record.idleTimeoutMs / 1000), resolutions: RESOLUTIONS[plan.key] || RESOLUTIONS.free }, 200, { "cache-control": "no-store" });
      }
      if (action === "screenshot") {
        const d = await up.json().catch(() => null);
        if (d) {
          const gate = this.frameGate.get(sid) || { t: 0, seq: 0 };
          if (d.image) { gate.t = Date.now(); gate.seq = d.seq || gate.seq; record.lastUrl = d.url || record.lastUrl; await this.ctx.storage.put("node-session:" + sid, record); }
          this.frameGate.set(sid, gate);
        }
        return json(d || {}, 200, { "cache-control": "no-store" });
      }
      if (action === "settings") { const d = await up.json().catch(() => ({})); return json({ ok: true, settings: record.settings, fps: record.fps, ...d }, 200, { "cache-control": "no-store" }); }
      return new Response(up.body, { status: up.status, headers: { "content-type": up.headers.get("content-type") || "application/json", "cache-control": "no-store" } });
    } catch { return json({ error: "Браузерный узел временно недоступен." }, 502); }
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
    if (!["google", "github"].includes(b.provider) || !/^[a-f0-9]{64}$/.test(b.state || "") || !/^[a-f0-9]{64}$/.test(b.authTokenHash || "") || !/^[a-zA-Z0-9_-]{1,128}$/.test(String(p.id || ""))) return json({ error: "Данные аккаунта некорректны." }, 400);
    const now = Date.now();
    const result = await this.ctx.storage.transaction(async (txn) => {
      const sk = "oauth:" + b.state, sr = await txn.get(sk);
      if (!sr || sr.provider !== b.provider || sr.expiresAt <= now) { await txn.delete(sk); return { error: "Срок проверки входа истёк.", status: 403 }; }
      await txn.delete(sk);
      const userId = b.provider + ":" + String(p.id), uk = "user:" + userId;
      const ex = await txn.get(uk);
      const u = ex || { id: userId, provider: b.provider, name: p.name || "Пользователь NEXUS", email: p.email || null, avatarUrl: p.avatarUrl || null, createdAt: now, lastLoginAt: now, loginCount: 0, subscription: { plan: "free", status: "active", startedAt: now, expiresAt: null, features: [], updatedAt: now }, purchases: [] };
      u.name = p.name || u.name; u.email = p.email || u.email || null; u.avatarUrl = p.avatarUrl || u.avatarUrl || null;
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
  async logout(request) { const b = await request.json().catch(() => ({})); if (b.tokenHash && /^[a-f0-9]{64}$/.test(b.tokenHash)) await this.ctx.storage.delete("auth:" + b.tokenHash); return json({ ok: true }); }
  async setSubscription(request) {
    const b = await request.json().catch(() => ({}));
    const userId = String(b.userId || ""), plan = String(b.plan || ""), status = String(b.status || "active");
    if (!userId || userId.length > 160 || !["free", "pro", "pro_plus", "custom"].includes(plan) || !["active", "cancelled", "expired", "pending"].includes(status)) return json({ error: "Проверьте userId, plan и status." }, 400);
    const u = await this.ctx.storage.get("user:" + userId);
    if (!u) return json({ error: "Пользователь не найден." }, 404);
    const startedAt = b.startedAt == null ? Date.now() : Number(b.startedAt);
    const expiresAt = b.expiresAt == null ? null : Number(b.expiresAt);
    if (!Number.isFinite(startedAt) || (expiresAt !== null && !Number.isFinite(expiresAt))) return json({ error: "Даты в миллисекундах." }, 400);
    u.subscription = { plan, status, startedAt, expiresAt, features: Array.isArray(b.features) ? b.features.filter((v) => typeof v === "string").slice(0, 50).map((v) => v.slice(0, 80)) : [], updatedAt: Date.now() };
    if (Array.isArray(b.purchases)) u.purchases = b.purchases.filter((v) => v && typeof v === "object").slice(0, 100).map((v) => ({ id: String(v.id || randomHex(8)).slice(0, 80), title: String(v.title || "Покупка NEXUS").slice(0, 120), purchasedAt: Number.isFinite(Number(v.purchasedAt)) ? Number(v.purchasedAt) : Date.now(), expiresAt: v.expiresAt == null ? null : Number(v.expiresAt) }));
    await this.ctx.storage.put("user:" + userId, u);
    return json({ ok: true, account: publicAccount(u) });
  }
}

export class NexusBrowser extends DurableObject {
  async fetch() { return json({ error: "Контейнерный режим отключён. Используется пул узлов." }, 410); }
}
