'use strict';
const express = require('express');
const cookieParser = require('cookie-parser');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const crypto = require('crypto');

const app = express();
app.use(express.json());
app.use(cookieParser());

const TOKEN = process.env.BROWSER_NODE_TOKEN;
const sessions = new Map();

// Защита от несанкционированного доступа
function auth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const provided = authHeader.replace('Bearer ', '');
  if (!TOKEN || provided !== TOKEN) {
    return res.status(403).json({ error: 'Доступ запрещен' });
  }
  next();
}

// Один процесс Chromium на весь сервер (экономит RAM)
let browserPromise = null;
async function getBrowser() {
  if (browserPromise) return browserPromise;
  browserPromise = (async () => {
    return puppeteer.launch({
      executablePath: await chromium.executablePath(),
      headless: 'new',
      args: [
        ...chromium.args,
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-extensions',
        '--disable-background-networking',
        '--mute-audio',
        '--lang=en-US',
        '--timezone=UTC'
      ],
      protocolTimeout: 60000
    });
  })();
  return browserPromise;
}

// Создание новой вкладки (сессии) — БЕЗЛИМИТ
app.post('/node/sessions', auth, async (req, res) => {
  try {
    const browser = await getBrowser();
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto('https://duckduckgo.com', { 
      waitUntil: 'domcontentloaded', 
      timeout: 30000 
    }).catch(() => {});
    
    const sessionId = crypto.randomBytes(6).toString('hex');
    sessions.set(sessionId, { 
      context, 
      page, 
      lastSeen: Date.now(),
      createdAt: Date.now()
    });
    
    console.log(`[session] created ${sessionId}, total: ${sessions.size}`);
    res.json({ sessionId });
  } catch (e) {
    console.error('[create]', e);
    res.status(500).json({ error: 'Не удалось запустить Chromium: ' + e.message });
  }
});

// Статус сессии
app.get('/node/sessions/:id', auth, (req, res) => {
  const s = sessions.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Сессия не найдена' });
  s.lastSeen = Date.now();
  res.json({ url: s.page.url() });
});

// Скриншот (отправляем кадр на фронтенд)
app.get('/node/sessions/:id/screenshot', auth, async (req, res) => {
  const s = sessions.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Сессия не найдена' });
  s.lastSeen = Date.now();
  try {
    const buf = await s.page.screenshot({ 
      type: 'jpeg', 
      quality: 50, 
      optimizeForSpeed: true 
    });
    res.json({ image: buf.toString('base64'), url: s.page.url() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Ввод (клики, скролл, клавиатура)
app.post('/node/sessions/:id/input', auth, async (req, res) => {
  const s = sessions.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Сессия не найдена' });
  s.lastSeen = Date.now();
  
  const { action, x, y, text, key, url, button, delta_x, delta_y, ctrl, shift, alt, meta } = req.body;
  const p = s.page;
  
  try {
    if (action === 'click') {
      await p.mouse.click(+x||0, +y||0, { 
        button: button === 'right' ? 'right' : 'left' 
      });
    }
    else if (action === 'wheel') {
      await p.mouse.wheel({ deltaX: +delta_x||0, deltaY: +delta_y||0 });
    }
    else if (action === 'type') {
      await p.keyboard.type(String(text||''), { delay: 5 });
    }
    else if (action === 'key') {
      const mods = [];
      if (ctrl) mods.push('Control');
      if (shift) mods.push('Shift');
      if (alt) mods.push('Alt');
      if (meta) mods.push('Meta');
      for (const m of mods) await p.keyboard.down(m);
      await p.keyboard.press(String(key||'Enter'));
      for (const m of mods.reverse()) await p.keyboard.up(m);
    }
    else if (action === 'navigate') {
      let u = String(url||'').trim();
      if (u) { 
        if (!/^https?:\/\//i.test(u)) u = 'https://' + u; 
        await p.goto(u, { waitUntil: 'domcontentloaded', timeout: 30000 }); 
      }
    }
    res.json({ ok: true, url: p.url() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Завершение сессии
app.delete('/node/sessions/:id', auth, async (req, res) => {
  const s = sessions.get(req.params.id);
  if (s) {
    sessions.delete(req.params.id);
    try { await s.context.close(); } catch(e){}
    console.log(`[session] closed ${req.params.id}, remaining: ${sessions.size}`);
  }
  res.json({ ok: true });
});

// Уборщик: закрывает вкладки которые не трогали 2 часа (безлимит по времени!)
setInterval(() => {
  const now = Date.now();
  for (const [id, s] of sessions) {
    if (now - s.lastSeen > 2 * 60 * 60 * 1000) { // 2 часа бездействия
      sessions.delete(id);
      s.context.close().catch(()=>{});
      console.log(`[janitor] closed idle session ${id}`);
    }
  }
}, 60000);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ 
    ok: true, 
    service: 'NEXUS Browser Node',
    sessions: sessions.size,
    uptime: process.uptime()
  });
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
  console.log(`[NEXUS Node] Browser node listening on ${PORT}`);
  console.log(`[NEXUS Node] Token protection: ${TOKEN ? 'enabled' : 'DISABLED'}`);
});
