import { DurableObject } from "cloudflare:workers";

const BROWSER_PORT = 8080;
const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const SESSION_MAX_LIFETIME_MS = 2 * 60 * 60 * 1000;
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
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 32);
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health" && request.method === "GET") {
      return json({ ok: true, service: "NEXUS", backend: "cloudflare-containers" });
    }

    if (url.pathname === "/api/session" && request.method === "POST") {
      const origin = request.headers.get("origin");
      if (origin && origin !== url.origin) {
        return json({ error: "Недопустимый источник запроса." }, 403);
      }
      const managerId = env.SESSION_MANAGER.idFromName("global");
      const managerRequest = new Request("https://nexus-manager.internal/create", request);
      managerRequest.headers.set("x-nexus-public-origin", url.origin);
      return env.SESSION_MANAGER.get(managerId).fetch(managerRequest);
    }

    const match = url.pathname.match(/^\/s\/([a-f0-9]{12})(\/.*)?$/);
    if (match) {
      const sessionId = match[1];
      const innerPath = match[2] || "/";
      if (innerPath.startsWith("/__")) return new Response("Not found", { status: 404 });

      const stubId = env.BROWSER_SESSIONS.idFromName(sessionId);
      const headers = new Headers(request.headers);
      headers.set("x-nexus-session-prefix", `/s/${sessionId}`);
      const internalUrl = new URL(request.url);
      internalUrl.pathname = innerPath;
      const forwarded = new Request(internalUrl, request);
      for (const [key, value] of headers) forwarded.headers.set(key, value);
      return env.BROWSER_SESSIONS.get(stubId).fetch(forwarded);
    }

    return env.ASSETS.fetch(request);
  },
};

export class SessionManager extends DurableObject {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/ended" && request.method === "POST" && isInternal(request)) {
      const body = await request.json().catch(() => ({}));
      if (typeof body.sessionId === "string" && /^[a-f0-9]{12}$/.test(body.sessionId)) {
        await this.ctx.storage.delete(`session:${body.sessionId}`);
      }
      return json({ ok: true });
    }
    if (url.pathname !== "/create" || request.method !== "POST") {
      return new Response("Not found", { status: 404 });
    }
    return this.createSession(request);
  }

  async createSession(request) {
    const now = Date.now();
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
        ipKey,
        createdAt: now,
        expiresAt: now + SESSION_MAX_LIFETIME_MS,
        status: "starting",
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
        expiresAt: now + SESSION_MAX_LIFETIME_MS,
      });

      if (!start.ok) {
        const message = await start.text();
        throw new Error(message || `Контейнер вернул HTTP ${start.status}`);
      }

      await this.ctx.storage.put(sessionKey, {
        sessionId,
        ipKey,
        createdAt: now,
        expiresAt: now + SESSION_MAX_LIFETIME_MS,
        status: "active",
      });
      await this.ctx.storage.put(`rate:${ipKey}`, now);

      const origin = request.headers.get("x-nexus-public-origin");
      if (!origin) throw new Error("Не удалось определить публичный адрес Worker.");
      const browserUrl = `${origin}/s/${sessionId}/vnc.html?token=${token}&autoconnect=true&resize=scale&path=%2Fs%2F${sessionId}%2Fwebsockify`;
      return json({
        sessionId,
        url: browserUrl,
        expiresInSec: Math.floor(SESSION_MAX_LIFETIME_MS / 1000),
        idleTimeoutSec: Math.floor(SESSION_IDLE_TIMEOUT_MS / 1000),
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

    // После перезапуска Durable Object восстанавливаем тайм-аут уже работающего контейнера.
    if (this.ctx.container?.running) {
      void this.ctx.blockConcurrencyWhile(() =>
        this.ctx.container.setInactivityTimeout(SESSION_IDLE_TIMEOUT_MS),
      );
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
          "set-cookie": `${COOKIE_NAME}=${session.token}; Path=${prefix}/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(SESSION_MAX_LIFETIME_MS / 1000)}`,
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

    if (!container.running) {
      container.start({
        image: container.images.browser,
        instance: "standard-1",
        enableInternet: true,
      });
    }
    this.observeExit();
    await container.setInactivityTimeout(SESSION_IDLE_TIMEOUT_MS);

    const port = container.getTcpPort(BROWSER_PORT);
    let lastError;
    for (let attempt = 0; attempt < 90; attempt++) {
      try {
        const response = await port.fetch("http://container/health", {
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
      .then(() => console.log("NEXUS browser container exited"))
      .catch((error) => console.error("NEXUS browser container failed", error))
      .finally(async () => {
        await this.releaseManagerSlot();
        this.monitoring = undefined;
      });
    this.ctx.waitUntil(this.monitoring);
  }

  async releaseManagerSlot() {
    const session = await this.ctx.storage.get("session");
    if (!session?.sessionId) return;
    const managerId = this.env.SESSION_MANAGER.idFromName("global");
    const manager = this.env.SESSION_MANAGER.get(managerId);
    await internalSessionRequest(manager, "/ended", { sessionId: session.sessionId }).catch((error) => {
      console.warn("NEXUS session slot cleanup warning", error);
    });
  }

  async closeSession() {
    try {
      if (this.ctx.container?.running) await this.ctx.container.destroy("NEXUS session closed");
    } catch (error) {
      console.warn("NEXUS container cleanup warning", error);
    }
    await this.ctx.storage.delete("session");
    await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const session = await this.ctx.storage.get("session");
    if (session && session.expiresAt <= Date.now()) await this.closeSession();
  }
}
