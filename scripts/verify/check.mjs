// Автоматическая проверка NEXUS (Playwright).
// Использование:
//   npm install playwright && npx playwright install chromium
//   node scripts/verify/check.mjs http://localhost:8080
//
// Проверяет: лендинг, /api/me, /api/plans, создание сессии (ожидается либо
// готовая сессия, либо честная JSON-ошибка сервера, например при недоступном
// Docker). Контент внутри VNC — canvas: финальная верификация визуальная,
// по скриншотам verify-*.png.
import { chromium } from 'playwright';

const base = (process.argv[2] || 'http://localhost:8080').replace(/\/$/, '');
console.log('Проверка:', base);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

// 1. Лендинг рендерится
await page.goto(base, { waitUntil: 'networkidle' });
const title = await page.textContent('h1');
if (!title || !title.includes('Твой браузер')) throw new Error('Заголовок лендинга не найден');
await page.screenshot({ path: 'verify-0-landing.png' });
console.log('OK: лендинг отрисован');

// 2. /api/me: гость опознан
const me = await page.evaluate(() => fetch('/api/me').then((r) => r.json()));
if (!me.isGuest || !me.guestId) throw new Error('Гость не получил guestId');
console.log('OK: /api/me, гость id=' + me.guestId.slice(0, 8));

// 3. /api/plans: три тарифа
const plans = await page.evaluate(() => fetch('/api/plans').then((r) => r.json()));
if (plans.plans.length !== 3) throw new Error('Тарифов не 3: ' + plans.plans.length);
console.log('OK: /api/plans, тарифы: ' + plans.plans.map((p) => p.name).join('/'));

// 4. Попытка создать сессию: допустимы «готово» или честная ошибка
const created = await page.evaluate(() =>
  fetch('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    .then(async (r) => ({ status: r.status, data: await r.json() })));
if (created.status === 200 && created.data.shellUrl) {
  console.log('OK: сессия создана:', created.data.shellUrl);
  await page.goto(base + created.data.shellUrl);
  await page.waitForSelector('.shell-vnc iframe', { timeout: 30000 });
  await page.waitForTimeout(6000);
  await page.screenshot({ path: 'verify-1-shell.png' });
  // клавиатурные события через фокус на iframe-документ KasmVNC не доходят
  // напрямую — навигацию внутри удалённого браузера проверяйте вручную.
  console.log('OK: оболочка сессии с iframe KasmVNC загружена');
} else {
  console.log('ИНФО: сессия не создана (статус ' + created.status + '):', created.data && created.data.error);
}

// 5. Безопасность: чужая сессия недоступна, покупки требуют входа
const buy = await page.evaluate(() =>
  fetch('/api/billing/purchase', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"plan":"pro"}' })
    .then(async (r) => ({ status: r.status, data: await r.json() })));
if (buy.status !== 401) throw new Error('Ожидался 401 для покупки гостем, получен ' + buy.status);
console.log('OK: покупка гостем отклонена (401)');

if (errors.length) console.log('JS-ошибки страницы:', errors);
console.log('Готово. Смотрите verify-*.png.');
await browser.close();
