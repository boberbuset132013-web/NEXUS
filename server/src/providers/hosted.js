'use strict';
/* Провайдер C: управляемый Chromium (Steel.dev или Browserbase).
   Отдаёт live-view URL — клиент показывает его в iframe, ввод идёт напрямую
   к провайдеру, наш сервер только владеет сессией и следит за лимитами. */

const STEEL_KEY = process.env.STEEL_API_KEY || '';
const BB_KEY = process.env.BROWSERBASE_API_KEY || '';
const BB_PROJECT = process.env.BROWSERBASE_PROJECT_ID || '';
const USE_PROXY = String(process.env.HOSTED_USE_PROXY || 'true') === 'true';

function quotaError(status, msg) {
  const e = new Error(msg);
  e.status = status;
  e.quota = status === 402 || status === 429;
  return e;
}

async function jfetch(url, opts) {
  const r = await fetch(url, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw quotaError(r.status, data.message || data.error || ('HTTP ' + r.status));
  return data;
}

function viewport(resolution) {
  const m = /^(\d+)x(\d+)$/.exec(resolution || '');
  return m ? { width: +m[1], height: +m[2] } : { width: 1280, height: 800 };
}

const steel = {
  key: 'steel',
  mode: 'live',
  available: () => Boolean(STEEL_KEY),
  capacity: () => +(process.env.STEEL_MAX_SESSIONS || 2),

  async create({ minutes, resolution }) {
    const vp = viewport(resolution);
    const data = await jfetch('https://api.steel.dev/v1/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'steel-api-key': STEEL_KEY },
      body: JSON.stringify({
        timeout: Math.min(6 * 3600000, minutes * 60000),
        useProxy: USE_PROXY,
        solveCaptchas: false,
        dimensions: vp
      })
    });
    const viewer = data.sessionViewerUrl || data.liveViewUrl || data.viewerUrl;
    if (!viewer) throw new Error('Steel не вернул sessionViewerUrl');
    return { remoteId: data.id, viewerUrl: viewer, provider: 'steel' };
  },

  async destroy(remoteId) {
    await fetch('https://api.steel.dev/v1/sessions/' + encodeURIComponent(remoteId) + '/release', {
      method: 'POST', headers: { 'steel-api-key': STEEL_KEY }
    }).catch(() => {});
  },

  async health() { return { available: Boolean(STEEL_KEY) }; }
};

const browserbase = {
  key: 'browserbase',
  mode: 'live',
  available: () => Boolean(BB_KEY && BB_PROJECT),
  capacity: () => +(process.env.BROWSERBASE_MAX_SESSIONS || 2),

  async create({ minutes, resolution }) {
    const vp = viewport(resolution);
    const data = await jfetch('https://api.browserbase.com/v1/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-bb-api-key': BB_KEY },
      body: JSON.stringify({
        projectId: BB_PROJECT,
        keepAlive: true,
        timeout: Math.min(21600, minutes * 60),
        browserSettings: { viewport: vp }
      })
    });
    const viewer = data.debuggerFullscreenUrl || data.debuggerUrl ||
      ('https://www.browserbase.com/sessions/' + data.id);
    return { remoteId: data.id, viewerUrl: viewer, provider: 'browserbase' };
  },

  async destroy(remoteId) {
    await fetch('https://api.browserbase.com/v1/sessions/' + encodeURIComponent(remoteId), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-bb-api-key': BB_KEY },
      body: JSON.stringify({ projectId: BB_PROJECT, status: 'REQUEST_RELEASE' })
    }).catch(() => {});
  },

  async health() { return { available: Boolean(BB_KEY && BB_PROJECT) }; }
};

module.exports = { steel, browserbase };
