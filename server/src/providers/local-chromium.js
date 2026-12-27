'use strict';
/* Провайдер A: локальный Chromium как процесс (без Docker).
   Каждая сессия = отдельный BrowserContext в одном процессе Chromium.
   Изоляция процессная: cookies/storage изолированы, но PID общий. */
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const chromium = process.env.CHROME_PATH ? null : require('@sparticuz/chromium');
const os = require('os');

let browser = null;

// Флаги Chromium для максимальной производительности рендеринга
const CHROMIUM_ARGS = [
  ...(chromium ? chromium.args : []),
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--disable-gpu',

  // ⚡ Рендеринг
  '--disable-partial-raster',
  '--disable-smooth-scrolling',
  '--disable-threaded-animation',
  '--disable-threaded-scrolling',
  '--disable-checker-imaging',
  '--disable-new-content-rendering-timeout',
  '--disable-image-animation-resync',
  '--disable-features=TranslateUI,AudioServiceOutOfProcess,SiteIsolationForPasswordSites',

  // ⚡ Сеть/ресурсы
  '--disable-background-networking',
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--disable-client-side-phishing-detection',
  '--disable-component-update',
  '--disable-default-apps',
  '--disable-domain-reliability',
  '--disable-hang-monitor',
  '--disable-ipc-flooding-protection',
  '--disable-popup-blocking',
  '--disable-prompt-on-repost',
  '--disable-sync',
  '--disable-translate',
  '--metrics-recording-only',
  '--no-first-run',
  '--safebrowsing-disable-auto-update',

  // ⚡ Сжатие кадров
  '--force-color-profile=srgb',
  '--enable-unsafe-swiftshader',
  '--mute-audio',

  // ⚡ Приватность
  '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
  '--disable-blink-features=AutomationControlled',
  '--lang=en-US', '--timezone=UTC'
];

// Мониторинг ресурсов
const metrics = { cpu: 0, ramMb: 0, frames: 0 };
setInterval(() => {
  const mem = process.memoryUsage();
  metrics.ramMb = Math.round(mem.rss / 1048576);
  metrics.cpu = os.loadavg()[0] / os.cpus().length;
}, 2000).unref();

async function ensure() {
  if (browser && browser.connected) return browser;
  const exe = process.env.CHROME_PATH || await chromium.executablePath();
  if (!fs.existsSync(exe)) throw new Error('Chromium не найден: ' + exe + '. Укажите CHROME_PATH с путём к chrome.exe.');
  browser = await puppeteer.launch({
    executablePath: exe,
    headless: 'new',
    args: CHROMIUM_ARGS,
    protocolTimeout: 60000
  });
  browser.on('disconnected', () => { browser = null; });
  return browser;
}

// ⚡ Адаптивное качество: чем выше нагрузка, тем ниже quality/fps
function getAdaptiveParams() {
  const cpu = metrics.cpu;
  if (cpu > 0.85) return { quality: 25, fps: 12, maxWidth: 960, maxHeight: 600 };
  if (cpu > 0.65) return { quality: 35, fps: 18, maxWidth: 1120, maxHeight: 700 };
  if (cpu > 0.45) return { quality: 45, fps: 24, maxWidth: 1280, maxHeight: 800 };
  return { quality: 55, fps: 30, maxWidth: 1280, maxHeight: 800 };
}

async function createSession(resolution = '1280x800') {
  const b = await ensure();
  const context = await b.createBrowserContext();
  const page = await context.newPage();
  const m = /^(\d+)x(\d+)$/.exec(resolution);
  const vp = m ? { width: +m[1], height: +m[2] } : { width: 1280, height: 800 };

  await page.setViewport({ ...vp, deviceScaleFactor: 1 });
  await page.setUserAgent(
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
  );

  // ⚡ CDP-сессия для низкоуровневых оптимизаций
  const cdp = await page.target().createCDPSession();

  // Отключаем ненужные домены CDP
  await cdp.send('Performance.enable');
  await cdp.send('Overlay.disable');
  await cdp.send('DOM.disable');
  await cdp.send('CSS.disable');
  await cdp.send('Network.disable');
  await cdp.send('Log.disable');
  await cdp.send('Debugger.disable');

  await page.goto('https://duckduckgo.com/', {
    waitUntil: 'domcontentloaded', timeout: 45000
  }).catch(() => {});

  return { context, page, cdp, vp };
}


async function sendInput(handle, action) {
  const p = handle.page;
  if (!p || p.isClosed()) throw new Error('Страница браузера уже закрыта');
  if (action.action === 'click') {
    await p.mouse.click(+action.x || 0, +action.y || 0, {
      button: action.button === 'right' ? 'right' : 'left'
    });
  } else if (action.action === 'wheel') {
    await p.mouse.wheel({ deltaX: +action.delta_x || 0, deltaY: +action.delta_y || 0 });
  } else if (action.action === 'type') {
    await p.keyboard.type(String(action.text || '').slice(0, 2000), { delay: 4 });
  } else if (action.action === 'key') {
    const mods = [];
    if (action.ctrl) mods.push('Control');
    if (action.shift) mods.push('Shift');
    if (action.alt) mods.push('Alt');
    if (action.meta) mods.push('Meta');
    for (const m of mods) await p.keyboard.down(m);
    try { await p.keyboard.press(String(action.key || 'Enter')); }
    finally { for (const m of mods.reverse()) await p.keyboard.up(m); }
  } else if (action.action === 'navigate') {
    let u = String(action.url || '').trim();
    if (u) {
      if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
      const parsed = new URL(u);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Разрешены только HTTP и HTTPS адреса');
      await p.goto(parsed.href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    }
  } else if (action.action === 'back') {
    await p.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {});
  } else if (action.action === 'forward') {
    await p.goForward({ waitUntil: 'domcontentloaded' }).catch(() => {});
  } else if (action.action === 'reload') {
    await p.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
  } else {
    throw new Error('Неизвестное действие браузера');
  }
  return p.url();
}

async function startStream(handle, onFrame) {
  const { cdp } = handle;
  const params = getAdaptiveParams();
  let lastAck = 0, pendingAcks = 0;

  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: params.quality,
    maxWidth: params.maxWidth,
    maxHeight: params.maxHeight,
    everyNthFrame: 1
  });

  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    metrics.frames++;
    pendingAcks++;

    // ⚡ Отправляем кадр сразу, ACK шлём батчами
    onFrame({
      data, format: 'jpeg',
      width: metadata.deviceWidth, height: metadata.deviceHeight,
      timestamp: metadata.timestamp, frameId: sessionId
    });

    // Батчим ACK: шлём каждые 3 кадра или по таймауту
    if (pendingAcks >= 3 || Date.now() - lastAck > 50) {
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
      pendingAcks = 0;
      lastAck = Date.now();
    }
  });

  // ⚡ Периодически пересчитываем качество
  const tuneTimer = setInterval(async () => {
    try {
      const newP = getAdaptiveParams();
      if (newP.quality !== params.quality) {
        params.quality = newP.quality;
        await cdp.send('Page.stopScreencast');
        await cdp.send('Page.startScreencast', {
          format: 'jpeg', quality: newP.quality,
          maxWidth: newP.maxWidth, maxHeight: newP.maxHeight
        });
      }
    } catch (e) { clearInterval(tuneTimer); }
  }, 5000);

  return {
    stop: async () => {
      clearInterval(tuneTimer);
      try { await cdp.send('Page.stopScreencast'); await cdp.detach(); } catch (e) {}
    },
    sendInput: (action) => sendInput(handle, action)
  };
}

module.exports = { createSession, startStream, sendInput, getAdaptiveParams, metrics };
