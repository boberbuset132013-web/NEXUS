import { DurableObject } from "cloudflare:workers";

const BROWSER_PORT = 6901;
const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const SESSION_MAX_LIFETIME_MS = 60 * 60 * 1000;
const MAX_CONCURRENT_SESSIONS = 1;
const CREATE_COOLDOWN_MS = 20 * 1000;
const COOKIE_NAME = "nexus_session";
const INTERNAL_HEADER = "x-nexus-internal";

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

function randomHex(bytes = 16) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (value) => value.toString(16).padStart(2, "0")).join("");
}

async function hashText(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function isInternal(request) {
  return request.headers.get(INTERNAL_HEADER) === "1";
}

function getCookie(request, name) {
  const cookieHeader = request.headers.get("cookie") || "";
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    const separator = trimmed.indexOf("=");
    if (separator > 0 && trimmed.slice(0, separator) === name) {
      return trimmed.slice(separator + 1);
    }
  }
  return null;
}

async function internalSessionRequest(stub, path, body) {
  return stub.fetch(`https://nexus-internal.invalid${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { [INTERNAL_HEADER]: "1", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const AUTH_COOKIE = "nexus_auth";
const AUTH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const GUEST_COOKIE = "nexus_guest";
const GUEST_TTL_SECONDS = 31536000;

const PUBLIC_PLANS = [
  { key: "free", name: "Free", priceRub: 0, adFree: false, limits: { maxSessions: 1, sessionMinutes: 60, idleMinutes: 20, resolution: "1280x800" }, features: ["Удалённый браузер Chromium", "1 сессия одновременно", "До 1 часа работы", "Автозавершение после 20 минут бездействия", "Разрешение 1280×800", "С рекламой"] },
  { key: "pro", name: "Pro", priceRub: 200, adFree: true, limits: { maxSessions: 2, sessionMinutes: 360, idleMinutes: 20, resolution: "1600x900" }, features: ["Всё из Free, без рекламы", "2 сессии одновременно", "До 6 часов работы", "Автозавершение после 20 минут бездействия", "Разрешение 1600×900"] },
  { key: "proplus", name: "Plus", priceRub: 399, adFree: true, limits: { maxSessions: 4, sessionMinutes: 720, idleMinutes: 20, resolution: "1920x1080" }, features: ["Всё из Pro", "4 сессии одновременно", "До 12 часов работы", "Автозавершение после 20 минут бездействия", "Разрешение 1920×1080"] },
];

async function managerRequest(env, path, body) {
  const id = env.SESSION_MANAGER.idFromName("global");
  return internalSessionRequest(env.SESSION_MANAGER.get(id), path, body);
}

async function pkceChallenge(verifier) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const binary = Array.from(new Uint8Array(digest), (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function cookieValue(request, name) {
  return getCookie(request, name);
}

function fixedTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

function accountCookie(token, maxAge) {
  const secure = "Secure";
  const samesite = "SameSite=Lax";
  const httponly = "HttpOnly";
  const path = "Path=/";
  const maxAgeStr = `Max-Age=${maxAge}`;
  return `${AUTH_COOKIE}=${token}; ${path}; ${httponly}; ${secure}; ${samesite}; ${maxAgeStr}`;
}

function clearAccountCookie() {
  return `${AUTH_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

function oauthStateCookie(provider, state) {
  return `nexus_oauth_${provider}=${state}; Path=/auth/${provider}/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
}

function clearOAuthStateCookie(provider) {
  return `nexus_oauth_${provider}=; Path=/auth/${provider}/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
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

async function startOAuth(request, env, provider) {
  const clientId = provider === "google" ? env.GOOGLE_CLIENT_ID : env.GITHUB_CLIENT_ID;
  if (!clientId) return json({ error: `Вход через ${provider} ещё не настроен. Не добавлен Client ID.` }, 503);

  const state = randomHex(32);
  const codeVerifier = randomHex(32);
  const codeChallenge = await pkceChallenge(codeVerifier);
  const saved = await managerRequest(env, "/oauth/state", {
    provider,
    state,
    codeVerifier,
    expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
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
  
  if (!state || !cookieState || state !== cookieState || !/^[a-f0-9]{64}$/.test(state)) {
    return new Response(null, {
      status: 302,
      headers: { location: "/?auth_error=" + encodeURIComponent("Проверка входа не пройдена. Попробуйте ещё раз."), "set-cookie": clearCookie },
    });
  }
  if (url.searchParams.get("error")) {
    return new Response(null, {
      status: 302,
      headers: { location: "/?auth_error=" + encodeURIComponent("Вход отменён."), "set-cookie": clearCookie },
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
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: callback,
        grant_type: "authorization_code",
        code_verifier: codeVerifier,
      });
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: form,
        signal: AbortSignal.timeout(10000),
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
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: callback,
        code_verifier: codeVerifier,
      });
      const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
        body: githubTokenForm,
        signal: AbortSignal.timeout(10000),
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
          const verified = Array.isArray(emails) ? emails.find((item) => item.primary && item.verified) : null;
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
      state,
      provider,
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
    
    const headers = new Headers({
      location: "/",
      "cache-control": "no-store",
    });
    headers.append("set-cookie", clearCookie);
    headers.append("set-cookie", accountCookie(authToken, Math.floor(AUTH_TTL_MS / 1000)));
    
    return new Response(null, { status: 302, headers });
  } catch (error) {
    console.error("NEXUS OAuth error", provider, error);
    return new Response(null, {
      status: 302,
      headers: { location: "/?auth_error=" + encodeURIComponent(error.message || "Ошибка входа."), "set-cookie": clearCookie },
    });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Health check
    if (url.pathname === "/api/health" && request.method === "GET") {
      const backend = env.BROWSER_NODE_URL ? "huggingface-node" : (env.BROWSER_SESSIONS ? "cloudflare-containers" : "accounts-only");
      return json({ ok: true, service: "NEXUS", backend });
    }

    // OAuth routes
    if ((url.pathname === "/auth/google" || url.pathname === "/auth/google/start") && request.method === "GET") {
      return startOAuth(request, env, "google");
    }
    if ((url.pathname === "/auth/github" || url.pathname === "/auth/github/start") && request.method === "GET") {
      return startOAuth(request, env, "github");
    }
    if (url.pathname === "/auth/google/callback" && request.method === "GET") {
      return completeOAuth(request, env, "google");
    }
    if (url.pathname === "/auth/github/callback" && request.method === "GET") {
      return completeOAuth(request, env, "github");
    }

    // Get current user
    if ((url.pathname === "/api/account" || url.pathname === "/api/me") && request.method === "GET") {
      const account = await getSignedInAccount(request, env);
      const guestId = cookieValue(request, GUEST_COOKIE) || randomHex(16);
      const planKey = account?.effectivePlan === "pro_plus" ? "proplus" : (account?.effectivePlan || "free");
      const plan = PUBLIC_PLANS.find((item) => item.key === planKey) || PUBLIC_PLANS[0];
      const user = account ? { ...account, avatar: account.avatarUrl, plan: plan.key, planName: plan.name } : null;
      
      const headers = { "cache-control": "no-store" };
      if (!cookieValue(request, GUEST_COOKIE)) {
        headers["set-cookie"] = `${GUEST_COOKIE}=${guestId}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${GUEST_TTL_SECONDS}`;
      }
      
      return json({
        authenticated: Boolean(account),
        account,
        user,
        guestId: account ? null : guestId,
        isGuest: !account,
        plan: plan.key,
        planName: plan.name,
        limits: plan.limits,
        adFree: plan.adFree,
        adsEnabled: !plan.adFree,
        oauth: {
          google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
          github: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET)
        },
        billingDemo: false
      }, 200, headers);
    }

    // Get plans
    if (url.pathname === "/api/plans" && request.method === "GET") {
      return json({ plans: PUBLIC_PLANS, billingDemo: false }, 200, { "cache-control": "public, max-age=300" });
    }

    // Logout - ИСПРАВЛЕНО
    if ((url.pathname === "/api/logout" || url.pathname === "/auth/logout") && request.method === "POST") {
      if (request.headers.get("origin") !== url.origin) {
        return json({ error: "Недопустимый источник запроса." }, 403);
      }
      
      const token = cookieValue(request, AUTH_COOKIE);
      if (token && /^[a-f0-9]{64}$/.test(token)) {
        // Удаляем сессию из Durable Object
        await managerRequest(env, "/account/logout", { tokenHash: await hashText(token) });
      }
      
      // Возвращаем ответ с очищенным cookie
      return json({ ok: true }, 200, { 
        "set-cookie": clearAccountCookie(), 
        "cache-control": "no-store" 
      });
    }

    // Admin subscription
    if (url.pathname === "/api/admin/subscription" && request.method === "POST") {
      const key = request.headers.get("x-nexus-admin-key") || "";
      if (!env.NEXUS_ADMIN_KEY || !fixedTimeEqual(key, env.NEXUS_ADMIN_KEY)) {
        return json({ error: "Нет доступа." }, 403);
      }
      const body = await request.json().catch(() => null);
      if (!body) return json({ error: "Некорректный JSON." }, 400);
      const saved = await managerRequest(env, "/admin/subscription", body);
      return new Response(await saved.text(), {
        status: saved.status,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    }

    // Create session - ИСПРАВЛЕНО
    if (url.pathname === "/api/session" && request.method === "POST") {
      const origin = request.headers.get("origin");
      if (origin !== url.origin) {
        return json({ error: "Недопустимый источник запроса." }, 403);
      }
      
      // Проверяем наличие BROWSER_NODE_URL (но не требуем токен для тестирования)
      if (!env.BROWSER_NODE_URL) {
        return json({ 
          error: "Браузерный узел не настроен. Добавьте BROWSER_NODE_URL в Cloudflare Worker." 
        }, 503);
      }
      
      const account = await getSignedInAccount(request, env);
      let guestId = cookieValue(request, GUEST_COOKIE);
      const needsGuestCookie = !account && !/^[a-f0-9]{32}$/.test(guestId || "");
      if (needsGuestCookie) guestId = randomHex(16);
      
      const ownerId = account ? account.id : "guest:" + guestId;
      const response = await managerRequest(env, "/create-node", { 
        userId: ownerId, 
        publicOrigin: url.origin, 
        ip: request.headers.get("cf-connecting-ip") || "unknown" 
      });
      
      if (!needsGuestCookie) return response;
      
      const headers = new Headers(response.headers);
      headers.append("set-cookie", `${GUEST_COOKIE}=${guestId}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${GUEST_TTL_SECONDS}`);
      return new Response(response.body, { 
        status: response.status, 
        statusText: response.statusText, 
        headers 
      });
    }

    // Session proxy
    const nodeApi = url.pathname.match(/^\/api\/session\/([a-f0-9]{12})(?:\/(navigate|screenshot|input))?$/);
    if (nodeApi) {
      const sessionId = nodeApi[1];
      const action = nodeApi[2] || "status";
      const method = request.method;
      if (!["GET", "POST", "DELETE"].includes(method)) {
        return json({ error: "Метод не поддерживается." }, 405);
      }
      if (method === "POST" && request.headers.get("origin") !== url.origin) {
        return json({ error: "Недопустимый источник запроса." }, 403);
      }
      const token = request.headers.get("x-nexus-session-token") || "";
      const payload = { 
        sessionId, 
        action, 
        method, 
        tokenHash: await hashText(token), 
        body: method === "POST" ? await request.json().catch(() => ({})) : {} 
      };
      const response = await managerRequest(env, "/node-proxy", payload);
      return new Response(response.body, { 
        status: response.status, 
        headers: { 
          "content-type": response.headers.get("content-type") || "application/json; charset=utf-8", 
          "cache-control": "no-store" 
        } 
      });
    }

    // Cloudflare Containers proxy (если используется)
    const match = url.pathname.match(/^\/s\/([a-f0-9]{12})(\/.*)?$/);
    if (match) {
      const sessionId = match[1];
      const innerPath = match[2] || "/";
      if (innerPath.startsWith("/__")) {
        return new Response("Not found", { status: 404 });
      }

      if (!env.BROWSER_SESSIONS) {
        return json({ error: "Сервер браузера пока не подключён." }, 503);
      }
      
      const stubId = env.BROWSER_SESSIONS.idFromName(sessionId);
      const headers = new Headers(request.headers);
      headers.set("x-nexus-session-prefix", `/s/${sessionId}`);
      const internalUrl = new URL(request.url);
      internalUrl.pathname = innerPath;
      const forwarded = new Request(internalUrl, request);
      for (const [key, value] of headers) forwarded.headers.set(key, value);
      return env.BROWSER_SESSIONS.get(stubId).fetch(forwarded);
    }

    // Static assets
    return env.ASSETS.fetch(request);
  },
};

export class SessionManager extends DurableObject {
  async fetch(request) {
    if (!isInternal(request)) {
      return new Response("Not found", { status: 404 });
    }
    const url = new URL(request.url);
    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405 });
    }
    
    if (url.pathname === "/create") return this.createSession(request);
    if (url.pathname === "/create-node") return this.createNodeSession(request);
    if (url.pathname === "/node-proxy") return this.proxyNodeSession(request);
    if (url.pathname === "/oauth/state") return this.saveOAuthState(request);
    if (url.pathname === "/oauth/inspect") return this.inspectOAuthState(request);
    if (url.pathname === "/oauth/complete") return this.completeOAuth(request);
    if (url.pathname === "/account/me") return this.getAccount(request);
    if (url.pathname === "/account/logout") return this.logout(request);
    if (url.pathname === "/admin/subscription") return this.setSubscription(request);
    
    return new Response("Not found", { status: 404 });
  }

  async createNodeSession(request) {
    const body = await request.json().catch(() => ({}));
    const userId = String(body.userId || "");
    if (!userId || userId.length > 160) {
      return json({ error: "Не удалось определить владельца сессии." }, 400);
    }
    
    if (!this.env.BROWSER_NODE_URL) {
      return json({ error: "Браузерный узел не настроен." }, 503);
    }
    
    const now = Date.now();
    const user = userId.startsWith("guest:") ? null : await this.ctx.storage.get("user:" + userId);
    const sub = user?.subscription || {};
    const active = sub.status === "active" && (!sub.expiresAt || sub.expiresAt > now);
    const key = active && sub.plan === "pro_plus" ? "proplus" : active ? sub.plan : "free";
    const plan = PUBLIC_PLANS.find((p) => p.key === key) || PUBLIC_PLANS[0];
    const ipKey = await hashText(String(body.ip || "unknown"));
    
    const all = await this.ctx.storage.list({ prefix: "node-session:" });
    for (const [storageKey, item] of all) {
      if (!item || item.expiresAt <= now || now - item.lastSeenAt >= item.idleTimeoutMs) {
        await this.ctx.storage.delete(storageKey);
        if (item?.nodeSessionId && this.env.BROWSER_NODE_TOKEN) {
          fetch(this.env.BROWSER_NODE_URL.replace(/\/$/, "") + "/node/sessions/" + item.nodeSessionId, { 
            method: "DELETE", 
            headers: { authorization: "Bearer " + this.env.BROWSER_NODE_TOKEN } 
          }).catch(() => {});
        }
      } else {
        return json({ 
          error: item.ipKey === ipKey ? "У вас уже есть активная сессия NEXUS." : "Серверы временно заняты. Пожалуйста, попробуйте немного позже." 
        }, 503);
      }
    }
    
    let nodeResponse;
    try {
      const headers = { "content-type": "application/json" };
      if (this.env.BROWSER_NODE_TOKEN) {
        headers.authorization = "Bearer " + this.env.BROWSER_NODE_TOKEN;
      }
      
      nodeResponse = await fetch(this.env.BROWSER_NODE_URL.replace(/\/$/, "") + "/node/sessions", { 
        method: "POST", 
        headers, 
        body: "{}", 
        signal: AbortSignal.timeout(30000) 
      });
    } catch (error) {
      return json({ error: "Браузерный узел временно недоступен." }, 503);
    }
    
    if (!nodeResponse.ok) {
      const detail = await nodeResponse.text();
      return json({ 
        error: nodeResponse.status === 429 
          ? "Серверы временно заняты. Пожалуйста, попробуйте немного позже." 
          : "Не удалось запустить Chromium: " + detail.slice(0, 160) 
      }, nodeResponse.status === 429 ? 503 : 502);
    }
    
    const node = await nodeResponse.json();
    const sessionId = randomHex(6);
    const token = randomHex(24);
    const lifetimeMs = plan.limits.sessionMinutes * 60000;
    const record = { 
      sessionId, 
      userId, 
      ipKey, 
      nodeSessionId: node.sessionId, 
      tokenHash: await hashText(token), 
      plan: plan.key, 
      createdAt: now, 
      lastSeenAt: now, 
      expiresAt: now + lifetimeMs, 
      idleTimeoutMs: plan.limits.idleMinutes * 60000 
    };
    
    await this.ctx.storage.put("node-session:" + sessionId, record);
    
    const origin = String(body.publicOrigin || "");
    if (!origin.startsWith("https://")) {
      await this.ctx.storage.delete("node-session:" + sessionId);
      if (this.env.BROWSER_NODE_TOKEN) {
        fetch(this.env.BROWSER_NODE_URL.replace(/\/$/, "") + "/node/sessions/" + node.sessionId, { 
          method: "DELETE", 
          headers: { authorization: "Bearer " + this.env.BROWSER_NODE_TOKEN } 
        }).catch(() => {});
      }
      return json({ error: "Некорректный адрес сайта." }, 500);
    }
    
    const shellUrl = `${origin}/browser.html?sid=${sessionId}&token=${token}`;
    return json({ 
      sessionId, 
      url: shellUrl, 
      shellUrl, 
      expiresInSec: Math.floor(lifetimeMs / 1000), 
      idleTimeoutSec: Math.floor(record.idleTimeoutMs / 1000), 
      plan: plan.key 
    });
  }

  async proxyNodeSession(request) {
    const body = await request.json().catch(() => ({}));
    const sid = String(body.sessionId || "");
    const record = await this.ctx.storage.get("node-session:" + sid);
    
    if (!record) return json({ error: "Сессия не найдена." }, 404);
    if (!/^[a-f0-9]{64}$/.test(body.tokenHash || "") || body.tokenHash !== record.tokenHash) {
      return json({ error: "Нет доступа к сессии." }, 403);
    }
    
    const now = Date.now();
    if (record.expiresAt <= now || now - record.lastSeenAt >= record.idleTimeoutMs) {
      await this.ctx.storage.delete("node-session:" + sid);
      if (this.env.BROWSER_NODE_TOKEN) {
        fetch(this.env.BROWSER_NODE_URL.replace(/\/$/, "") + "/node/sessions/" + record.nodeSessionId, { 
          method: "DELETE", 
          headers: { authorization: "Bearer " + this.env.BROWSER_NODE_TOKEN } 
        }).catch(() => {});
      }
      return json({ error: "Сессия завершена по времени или бездействию." }, 410);
    }
    
    const action = String(body.action || "status");
    const routes = { status: "", navigate: "/navigate", screenshot: "/screenshot", input: "/input" };
    if (!(action in routes)) return json({ error: "Неизвестная операция." }, 400);
    
    if (body.method === "DELETE") {
      await this.ctx.storage.delete("node-session:" + sid);
      if (this.env.BROWSER_NODE_TOKEN) {
        fetch(this.env.BROWSER_NODE_URL.replace(/\/$/, "") + "/node/sessions/" + record.nodeSessionId, { 
          method: "DELETE", 
          headers: { authorization: "Bearer " + this.env.BROWSER_NODE_TOKEN } 
        }).catch(() => {});
      }
      return json({ ok: true });
    }
    
    const method = action === "status" || action === "screenshot" ? "GET" : "POST";
    try {
      const headers = {};
      if (this.env.BROWSER_NODE_TOKEN) {
        headers.authorization = "Bearer " + this.env.BROWSER_NODE_TOKEN;
      }
      if (method === "POST") {
        headers["content-type"] = "application/json";
      }
      
      const upstream = await fetch(
        this.env.BROWSER_NODE_URL.replace(/\/$/, "") + "/node/sessions/" + record.nodeSessionId + routes[action], 
        { 
          method, 
          headers, 
          ...(method === "POST" ? { body: JSON.stringify(body.body || {}) } : {}), 
          signal: AbortSignal.timeout(20000) 
        }
      );
      
      if (!upstream.ok) {
        return json({ error: "Браузерный узел вернул ошибку: " + upstream.status }, upstream.status);
      }
      
      if (action === "navigate" || action === "input") {
        record.lastSeenAt = now;
        await this.ctx.storage.put("node-session:" + sid, record);
      }
      
      if (action === "status") {
        const data = await upstream.json();
        return json({ 
          ...data, 
          sessionId: sid, 
          plan: record.plan, 
          expiresInSec: Math.max(0, Math.floor((record.expiresAt - now) / 1000)) 
        });
      }
      
      return new Response(upstream.body, { 
        status: upstream.status, 
        headers: { 
          "content-type": upstream.headers.get("content-type") || "application/json", 
          "cache-control": "no-store" 
        } 
      });
    } catch (error) {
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
        id: userId,
        provider: body.provider,
        name: profile.name || "Пользователь NEXUS",
        email: profile.email || null,
        avatarUrl: profile.avatarUrl || null,
        createdAt: now,
        lastLoginAt: now,
        loginCount: 0,
        subscription: {
          plan: "free",
          status: "active",
          startedAt: now,
          expiresAt: null,
          features: [],
          updatedAt: now,
        },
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
        userId,
        createdAt: now,
        expiresAt: Math.min(Number(body.authExpiresAt) || now + AUTH_TTL_MS, now + AUTH_TTL_MS),
      });
      
      return { user };
    });

    if (result.error) return json({ error: result.error }, result.status);
    return json({ ok: true, account: publicAccount(result.user) });
  }

  async getAccount(request) {
    const body = await request.json().catch(() => ({}));
    if (!/^[a-f0-9]{64}$/.test(body.tokenHash || "")) {
      return json({ error: "Не авторизован." }, 401);
    }
    
    const authKey = "auth:" + body.tokenHash;
    const auth = await this.ctx.storage.get(authKey);
    
    if (!auth || auth.expiresAt <= Date.now()) {
      if (auth) await this.ctx.storage.delete(authKey);
      return json({ error: "Сессия входа истекла." }, 401);
    }
    
    const user = await this.ctx.storage.get("user:" + auth.userId);
    if (!user) return json({ error: "Аккаунт не найден." }, 404);
    
    if (!user.lastSeenAt || Date.now() - user.lastSeenAt > 60 * 60 * 1000) {
      user.lastSeenAt = Date.now();
      await this.ctx.storage.put("user:" + auth.userId, user);
    }
    
    return json({ account: publicAccount(user) });
  }

  // ИСПРАВЛЕННЫЙ LOGOUT
  async logout(request) {
    const body = await request.json().catch(() => ({}));
    
    if (body.tokenHash && /^[a-f0-9]{64}$/.test(body.tokenHash)) {
      // Удаляем auth-запись
      await this.ctx.storage.delete("auth:" + body.tokenHash);
      
      // Опционально: можно также очистить lastSeenAt у пользователя
      // Но не удаляем самого пользователя, чтобы сохранить покупки и подписки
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

    user.subscription = {
      plan,
      status,
      startedAt,
      expiresAt,
      features,
      updatedAt: Date.now(),
    };
    user.purchases = purchases;
    
    await this.ctx.storage.put("user:" + userId, user);
    return json({ ok: true, account: publicAccount(user) });
  }

  async createSession(request) {
    const body = await request.json().catch(() => ({}));
    const userId = String(body.userId || "");
    
    if (!userId || userId.length > 160) {
      return json({ error: "Для создания браузера нужен аккаунт NEXUS." }, 401);
    }
    if (!this.env.BROWSER_SESSIONS) {
      return json({ error: "Сервер Chromium не подключён." }, 503);
    }
    
    const now = Date.now();
    const user = await this.ctx.storage.get("user:" + userId);
    const subscription = user?.subscription || {};
    const subscriptionActive = subscription.status === "active" && (!subscription.expiresAt || subscription.expiresAt > now);
    const rawPlan = subscriptionActive ? String(subscription.plan || "free") : "free";
    const planKey = rawPlan === "pro_plus" ? "proplus" : rawPlan;
    const selectedPlan = PUBLIC_PLANS.find((item) => item.key === planKey) || PUBLIC_PLANS[0];
    const sessionLifetimeMs = selectedPlan.limits.sessionMinutes * 60 * 1000;
    const idleTimeoutMs = selectedPlan.limits.idleMinutes * 60 * 1000;
    const clientIp = request.headers.get("cf-connecting-ip") || "unknown";
    const ipKey = await hashText(clientIp);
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
        } else {
          active.push(record);
        }
      }

      if (active.some((record) => record.ipKey === ipKey)) {
        return { ok: false, status: 429, error: "У вас уже есть активная сессия NEXUS." };
      }
      if (active.length >= MAX_CONCURRENT_SESSIONS) {
        return { ok: false, status: 503, error: "Все места заняты. Попробуйте позже." };
      }

      const cooldownKey = `rate:${ipKey}`;
      const lastCreated = await txn.get(cooldownKey);
      if (lastCreated && now - lastCreated < CREATE_COOLDOWN_MS) {
        return { ok: false, status: 429, error: "Подождите немного перед созданием следующей сессии." };
      }

      await txn.put(sessionKey, {
        sessionId,
        userId,
        ipKey,
        createdAt: now,
        expiresAt: now + sessionLifetimeMs,
        status: "starting",
        plan: selectedPlan.key,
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
        sessionId,
        token,
        expiresAt: now + sessionLifetimeMs,
        idleTimeoutMs,
      });

      if (!start.ok) {
        const message = await start.text();
        throw new Error(message || `Контейнер вернул HTTP ${start.status}`);
      }

      await this.ctx.storage.put(sessionKey, {
        sessionId,
        userId,
        ipKey,
        createdAt: now,
        expiresAt: now + sessionLifetimeMs,
        status: "active",
        plan: selectedPlan.key,
      });
      await this.ctx.storage.put(`rate:${ipKey}`, now);

      const origin = request.headers.get("x-nexus-public-origin");
      if (!origin) throw new Error("Не удалось определить публичный адрес Worker.");
      
      const browserUrl = `${origin}/s/${sessionId}/vnc.html?token=${token}&autoconnect=true&resize=scale&path=%2Fs%2F${sessionId}%2Fwebsockify`;
      
      return json({
        sessionId,
        url: browserUrl,
        shellUrl: browserUrl,
        expiresInSec: Math.floor(sessionLifetimeMs / 1000),
        idleTimeoutSec: Math.floor(idleTimeoutMs / 1000),
        plan: selectedPlan.key,
      });
    } catch (error) {
      await this.ctx.storage.delete(sessionKey);
      const browserId = this.env.BROWSER_SESSIONS.idFromName(sessionId);
      await internalSessionRequest(this.env.BROWSER_SESSIONS.get(browserId), "/__close").catch(() => {});
      console.error("NEXUS session startup failed", error);
      return json({ error: `Не удалось запустить браузер: ${error.message}` }, 503);
    }
  }
}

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
      if (token !== session.token || request.method !== "GET" || url.pathname !== "/vnc.html") {
        return json({ error: "Недействительный токен сессии." }, 403);
      }
      const cleanUrl = new URL(request.url);
      cleanUrl.searchParams.delete("token");
      const location = `${prefix}${cleanUrl.pathname}${cleanUrl.search}`;
      return new Response(null, {
        status: 302,
        headers: {
          location,
          "set-cookie": `${COOKIE_NAME}=${session.token}; Path=${prefix}/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.max(0, Math.floor((session.expiresAt - Date.now()) / 1000))}`,
          "cache-control": "no-store",
        },
      });
    }

    if (getCookie(request, COOKIE_NAME) !== session.token) {
      return json({ error: "Нет доступа к этой сессии." }, 403);
    }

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
      console.error("NEXUS browser proxy failed", error);
      return json({ error: `Браузер временно недоступен: ${error.message}` }, 502);
    }
  }

  async startSession(request) {
    const body = await request.json().catch(() => ({}));
    if (typeof body.token !== "string" || !/^[a-f0-9]{48}$/.test(body.token)) {
      return json({ error: "Некорректный токен сессии." }, 400);
    }
    
    const current = await this.ctx.storage.get("session");
    if (current && current.expiresAt > Date.now()) {
      return json({ error: "Сессия уже создана." }, 409);
    }

    const session = {
      token: body.token,
      sessionId: body.sessionId,
      createdAt: Date.now(),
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
      console.error("NEXUS container startup failed", error);
      return json({ error: error.message }, 503);
    }
  }

  async ensureContainer() {
    this.starting ??= this.startAndWait().finally(() => {
      this.starting = undefined;
    });
    return this.starting;
  }

  async startAndWait() {
    const container = this.ctx.container;
    if (!container) throw new Error("Cloudflare Container binding отсутствует.");
    
    const session = await this.ctx.storage.get("session");
    const idleTimeoutMs = session?.idleTimeoutMs || SESSION_IDLE_TIMEOUT_MS;

    if (!container.running) {
      container.start({
        image: container.images.browser,
        instance: "standard-1",
        enableInternet: true,
      });
    }
    
    this.observeExit();
    await container.setInactivityTimeout(idleTimeoutMs);

    const port = container.getTcpPort(BROWSER_PORT);
    let lastError;
    
    for (let attempt = 0; attempt < 90; attempt++) {
      try {
        const response = await port.fetch("http://container/", {
          signal: AbortSignal.timeout(2000),
        });
        await response.body?.cancel();
        if (response.ok) return;
        lastError = new Error(`NEXUS gateway HTTP ${response.status}`);
      } catch (error) {
        lastError = error;
      }
      await scheduler.wait(1000);
    }
    
    throw new Error(`KasmVNC не запустился на порту ${BROWSER_PORT}: ${lastError?.message || "таймаут"}`);
  }

  observeExit() {
    if (this.monitoring || !this.ctx.container?.running) return;
    
    this.monitoring = this.ctx.container.monitor()
      .then(() => console.log("NEXUS browser container exited; session can restart until its expiry"))
      .catch((error) => console.error("NEXUS browser container failed", error))
      .finally(() => {
        this.monitoring = undefined;
      });
      
    this.ctx.waitUntil(this.monitoring);
  }

  async closeSession() {
    try {
      if (this.ctx.container?.running) {
        await this.ctx.container.destroy("NEXUS session closed");
      }
    } catch (error) {
      console.warn("NEXUS container cleanup warning", error);
    }
    
    await this.ctx.storage.delete("session");
    await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const session = await this.ctx.storage.get("session");
    if (session && session.expiresAt <= Date.now()) {
      await this.closeSession();
    }
  }
}
