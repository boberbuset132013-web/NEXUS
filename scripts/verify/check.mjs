// Автоматическая проверка прототипа NEXUS (Playwright).
// Использование:
//   npm install playwright && npx playwright install chromium
//   node scripts/verify/check.mjs http://localhost:8080
//
// Что проверяет: создаёт сессию, ждёт канвас KasmVNC, отправляет клавиатуру
// (Ctrl+L -> адрес -> Enter). Контент страницы внутри VNC — canvas, поэтому
// финальная верификация визуальная: смотрите скриншоты verify-*.png.
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://localhost:8080';
console.log('Проверка:', base);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

// 1. Лендинг и создание сессии
await page.goto(base, { waitUntil: 'networkidle' });
await page.click('#open-browser');
await page.waitForSelector('canvas', { timeout: 90000 });
console.log('OK: канвас удалённой сессии отрисован');
await page.waitForTimeout(5000);
await page.screenshot({ path: 'verify-1-connected.png' });

// 2. Навигация внутри удалённого браузера через клавиатуру
await page.mouse.click(640, 400);
await page.keyboard.press('Control+L');
await page.keyboard.type('example.com', { delay: 40 });
await page.keyboard.press('Enter');
await page.waitForTimeout(8000);
await page.screenshot({ path: 'verify-2-example.png' });
console.log('OK: клавиатурные события отправлены (Ctrl+L, ввод URL, Enter)');

// 3. Устойчивость соединения
const before = await page.evaluate(() => document.querySelectorAll('canvas').length);
await page.waitForTimeout(10000);
const after = await page.evaluate(() => document.querySelectorAll('canvas').length);
if (before > 0 && after > 0) console.log('OK: соединение держится 10+ секунд');

if (errors.length) console.log('JS-ошибки на странице:', errors);
console.log('Готово. Сравните verify-1-connected.png и verify-2-example.png визуально.');

await browser.close();
