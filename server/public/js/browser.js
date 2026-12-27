/* NEXUS — оболочка браузерной сессии (совместимо с server/src/sessions.js v0.3).
   Контракт сервера:
     • POST /api/session  → { sessionId(32 hex), plan, durationMin, shellUrl, vncUrl }
     • GET  /api/session/:id → { sessionId, plan, createdAt, expiresInSec }
     • DELETE /api/session/:id → { ok: true }
     • поток: /s/:id/vnc.html + WebSocket /s/:id/websockify
     • токен доступа — HttpOnly-cookie nexus_tok_<id> с Path=/s/<id>, в JS не попадает.
   Владелец проверяется сервером по cookie аккаунта/гостя, клиент ничего не подделывает. */
(function () {
'use strict';
if (window.__NEXUS_SHELL__) return;
window.__NEXUS_SHELL__ = true;

/* ---------------- DOM ---------------- */
var $ = function (id) { return document.getElementById(id); };
var frame     = $('vnc-frame');
var wrap      = $('vnc-wrap');
var overlay   = $('vnc-overlay');
var spin      = $('vnc-spin');
var ovTitle   = $('ov-title');
var ovText    = $('ov-text');
var ovErr     = $('ov-err');
var ovRetry   = $('ov-retry');
var elPlan    = $('shell-plan');
var elTimer   = $('shell-timer');
var elStatus  = $('shell-status');
var adBox     = $('shell-ad');
var adBody    = $('ad-body');
var btnRe     = $('btn-reconnect');
var btnFs     = $('btn-fullscreen');
var btnEnd    = $('btn-end');

/* ---------------- состояние ---------------- */
var sid = (new URLSearchParams(location.search).get('sid') || '').toLowerCase();
var stopped = false;
var loaded = false;
var connecting = false;
var expiresAt = 0;
var plan = 'free';
var attempts = 0;
var lastActivity = Date.now();
var statusTimer = null;
var countdownTimer = null;
var keepaliveTimer = null;
var loadWatchdog = null;
var probeTimer = null;

var POLL_IDLE = 15000;      // опрос статуса в спокойном режиме
var POLL_CONNECT = 3000;    // опрос пока подключаемся
var KEEPALIVE_EVERY = 60000;// продление lastSeen, если пользователь реально работает
var ACTIVE_WINDOW = 5 * 60000; // считаем пользователя активным 5 минут после ввода

/* ---------------- утилиты ---------------- */
function planName(k) { return { free: 'Free', pro: 'Pro', proplus: 'Pro+' }[k] || k || 'Free'; }
function planClass(k) {
  return 'pill ' + (k === 'pro' ? 'pill-pro' : k === 'proplus' ? 'pill-proplus' : 'pill-free');
}
function two(n) { return ('0' + n).slice(-2); }
function fmt(sec) {
  sec = Math.max(0, Math.floor(sec));
  var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h > 0 ? h + ':' + two(m) + ':' + two(s) : two(m) + ':' + two(s);
}
function setStatus(t) { if (elStatus) elStatus.textContent = t; }
function markActivity() { lastActivity = Date.now(); }

function showOverlay(title, text) {
  if (ovTitle) ovTitle.textContent = title;
  if (ovText) ovText.textContent = text || '';
  if (overlay) overlay.classList.remove('off');
}
function hideOverlay() { if (overlay) overlay.classList.add('off'); }

function stopTimers() {
  clearInterval(statusTimer); statusTimer = null;
  clearInterval(countdownTimer); countdownTimer = null;
  clearInterval(keepaliveTimer); keepaliveTimer = null;
  clearTimeout(loadWatchdog); loadWatchdog = null;
  clearTimeout(probeTimer); probeTimer = null;
}

/* Жёсткая остановка: сессия недоступна/истекла */
function fail(message, opts) {
  opts = opts || {};
  stopped = true;
  connecting = false;
  stopTimers();
  if (spin) spin.style.display = 'none';
  if (ovErr) { ovErr.textContent = message; ovErr.classList.remove('hidden'); }
  if (ovRetry) {
    ovRetry.classList.remove('hidden');
    ovRetry.textContent = opts.retryLabel || 'На главную';
  }
  showOverlay(opts.title || 'Сессия недоступна', opts.text || '');
  setStatus(opts.status || 'ошибка');
  try { frame.src = 'about:blank'; } catch (e) {}
}

/* ---------------- валидация ссылки ---------------- */
if (!/^[a-f0-9]{32}$/.test(sid)) {
  fail('Ссылка на сессию некорректна или устарела.\nВернитесь на главную и запустите браузер заново.', {
    title: 'Неверная ссылка',
    text: 'Адрес сессии должен содержать 32 hex-символа.',
    status: 'неверная ссылка'
  });
  return;
}
if (!frame) {
  // разметка не та — не падаем молча
  console.error('[NEXUS] не найден #vnc-frame: проверьте browser.html');
  return;
}

/* ---------------- API своей сессии ---------------- */
function api(method) {
  return fetch('/api/session/' + encodeURIComponent(sid), {
    method: method || 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'accept': 'application/json' }
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (data) {
      if (!r.ok) {
        var err = new Error(data && data.error ? data.error : 'HTTP ' + r.status);
        err.status = r.status;
        throw err;
      }
      return data;
    });
  });
}

/* Лёгкий запрос к прокси сессии: сервер обновляет lastSeen (touch) */
function keepalive() {
  if (stopped || document.hidden) return;
  if (Date.now() - lastActivity > ACTIVE_WINDOW) return; // пользователь ушёл — не продлеваем
  fetch('/s/' + sid + '/vnc.html', {
    method: 'HEAD',
    credentials: 'same-origin',
    cache: 'no-store'
  }).catch(function () {});
}

/* Проверка доступности потока: отличаем «контейнер ещё не готов» от «нет доступа» */
function probeStream() {
  return fetch('/s/' + sid + '/vnc.html', {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store'
  }).then(function (r) {
    if (r.status === 403) { var e = new Error('forbidden'); e.status = 403; throw e; }
    if (r.status === 404) { var e2 = new Error('gone'); e2.status = 404; throw e2; }
    if (!r.ok) { var e3 = new Error('HTTP ' + r.status); e3.status = r.status; throw e3; }
    return true;
  });
}

/* ---------------- подключение потока ---------------- */
function vncSrc() {
  return '/s/' + sid + '/vnc.html'
    + '?autoconnect=true'
    + '&resize=scale'
    + '&reconnect=true'
    + '&reconnect_delay=2000'
    + '&show_dot=true'
    + '&path=' + encodeURIComponent('/s/' + sid + '/websockify');
}

function connect() {
  if (stopped) return;
  connecting = true;
  loaded = false;
  attempts++;

  if (spin) spin.style.display = '';
  if (ovErr) ovErr.classList.add('hidden');
  if (ovRetry) ovRetry.classList.add('hidden');
  showOverlay('Подключаю поток…', 'Загружаю клиент KasmVNC. Обычно это занимает 5–15 секунд.');
  setStatus('подключение…');

  try { frame.src = 'about:blank'; } catch (e) {}
  // небольшая пауза, чтобы iframe гарантированно перезагрузился
  setTimeout(function () { if (!stopped) frame.src = vncSrc(); }, 60);

  clearTimeout(loadWatchdog);
  loadWatchdog = setTimeout(function () {
    if (loaded || stopped) return;
    ovText.textContent = 'Контейнер отвечает медленно. Проверяю доступность потока…';
    probeStream().then(function () {
      if (loaded || stopped) return;
      ovText.textContent = 'Поток доступен, но клиент ещё грузится. Если экран не появился — нажмите «Переподключить».';
      if (attempts < 3) {
        probeTimer = setTimeout(function () { if (!loaded && !stopped) connect(); }, 6000);
      }
    }).catch(function (e) {
      if (stopped) return;
      if (e.status === 403) {
        fail('Доступ к этой сессии запрещён.\nВойдите в тот же аккаунт (или тот же браузер для гостя) либо создайте новую сессию.', {
          title: 'Нет доступа', status: 'нет доступа'
        });
      } else if (e.status === 404) {
        fail('Сессия уже завершена сервером: истёк лимит времени или бездействие.\nСоздайте новую на главной странице.', {
          title: 'Сессия завершена', status: 'завершена'
        });
      } else {
        ovText.textContent = 'Поток пока недоступен (' + e.message + '). Повторяю попытку…';
        if (attempts < 5) probeTimer = setTimeout(function () { if (!stopped) connect(); }, 5000);
        else if (ovRetry) { ovRetry.classList.remove('hidden'); ovRetry.textContent = 'Переподключить'; }
      }
    });
  }, 18000);

  restartStatusPoll(POLL_CONNECT);
}

frame.addEventListener('load', function () {
  if (stopped) return;
  var src = frame.getAttribute('src') || '';
  if (!src || src === 'about:blank') return;
  loaded = true;
  connecting = false;
  attempts = 0;
  clearTimeout(loadWatchdog);
  clearTimeout(probeTimer);
  hideOverlay();
  setStatus('активна');
  restartStatusPoll(POLL_IDLE);
  markActivity();
  setTimeout(function () { try { frame.focus(); } catch (e) {} }, 250);
});

frame.addEventListener('error', function () {
  if (stopped || loaded) return;
  ovText.textContent = 'Не удалось загрузить клиент потока. Пробую ещё раз…';
  if (attempts < 5) probeTimer = setTimeout(function () { if (!stopped) connect(); }, 4000);
});

/* ---------------- статус, тариф, таймер ---------------- */
function applyStatus(st) {
  if (st.plan) {
    plan = st.plan;
    if (elPlan) { elPlan.textContent = planName(plan); elPlan.className = planClass(plan); }
    if (adBox) adBox.style.display = plan === 'free' ? '' : 'none';
    if (adBody && plan === 'free') {
      adBody.innerHTML = 'Место для рекламного блока · <a href="/#plans">' + planName('pro') + ' убирает рекламу</a>';
    }
  }
  if (typeof st.expiresInSec === 'number') {
    expiresAt = Date.now() + st.expiresInSec * 1000;
    tickCountdown();
  }
}

function pollStatus() {
  if (stopped) return;
  api('GET').then(function (st) {
    applyStatus(st);
    if (loaded) setStatus('активна');
    else if (!connecting) setStatus('ожидание потока…');
  }).catch(function (e) {
    if (e.status === 404) {
      fail('Сессия завершена сервером (лимит времени или бездействие).\nСоздайте новую на главной странице.', {
        title: 'Сессия завершена', status: 'завершена'
      });
    } else if (e.status === 403) {
      fail('Это не ваша сессия или доступ истёк.\nВойдите в тот же аккаунт либо создайте новую сессию.', {
        title: 'Нет доступа', status: 'нет доступа'
      });
    } else {
      setStatus('нет связи, повторяю…');
    }
  });
}

function tickCountdown() {
  if (!expiresAt || !elTimer) return;
  var left = Math.round((expiresAt - Date.now()) / 1000);
  elTimer.textContent = fmt(left);
  elTimer.classList.toggle('warn-ttl', left <= 120);
  if (left <= 0) {
    fail('Время сессии по тарифу ' + planName(plan) + ' истекло.\nСоздайте новую сессию на главной странице.', {
      title: 'Время истекло', status: 'время истекло'
    });
  } else if (left === 120) {
    setStatus('осталось 2 минуты');
  }
}

function restartStatusPoll(ms) {
  clearInterval(statusTimer);
  statusTimer = setInterval(function () { if (!document.hidden) pollStatus(); }, ms);
}

/* ---------------- управление ---------------- */
if (btnRe) btnRe.addEventListener('click', function () {
  if (stopped) { location.assign('/'); return; }
  attempts = 0;
  connect();
});

if (ovRetry) ovRetry.addEventListener('click', function () {
  if (stopped) { location.assign('/'); return; }
  attempts = 0;
  connect();
});

if (btnFs) btnFs.addEventListener('click', function () {
  var target = wrap || frame;
  var fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (!fsEl) {
    var req = target.requestFullscreen || target.webkitRequestFullscreen || target.msRequestFullscreen;
    if (req) { try { req.call(target); } catch (e) {} }
    else { try { frame.focus(); } catch (e) {} }
  } else {
    var exit = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
    if (exit) { try { exit.call(document); } catch (e) {} }
  }
});

function syncFsLabel() {
  if (!btnFs) return;
  var on = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  btnFs.title = on ? 'Выйти из полного экрана' : 'Во весь экран';
  var label = btnFs.querySelector('.hide-mobile');
  if (label) label.textContent = on ? 'Свернуть' : 'Весь экран';
}
document.addEventListener('fullscreenchange', syncFsLabel);
document.addEventListener('webkitfullscreenchange', syncFsLabel);

if (btnEnd) btnEnd.addEventListener('click', function () {
  if (!confirm('Завершить сессию? Контейнер и все его данные будут удалены.')) return;
  btnEnd.disabled = true;
  setStatus('завершаю…');
  api('DELETE').then(function () {
    stopped = true;
    stopTimers();
    try { frame.src = 'about:blank'; } catch (e) {}
    if (spin) spin.style.display = 'none';
    if (ovErr) ovErr.classList.add('hidden');
    if (ovRetry) ovRetry.classList.add('hidden');
    showOverlay('Сессия завершена', 'Контейнер удалён, данные стёрты. Возвращаю на главную…');
    setStatus('завершена');
    setTimeout(function () { location.assign('/'); }, 1100);
  }).catch(function (e) {
    btnEnd.disabled = false;
    if (e.status === 404) {
      fail('Сессия уже была завершена сервером.', { title: 'Сессия завершена', status: 'завершена' });
      return;
    }
    alert('Не удалось завершить сессию: ' + e.message);
    setStatus(loaded ? 'активна' : 'подключение…');
  });
});

/* ---------------- активность пользователя ---------------- */
['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (evt) {
  window.addEventListener(evt, markActivity, { passive: true });
});
if (wrap) wrap.addEventListener('pointerdown', function () {
  markActivity();
  try { frame.focus(); } catch (e) {}
});
window.addEventListener('focus', function () {
  markActivity();
  if (!stopped) pollStatus();
});

document.addEventListener('visibilitychange', function () {
  if (stopped) return;
  if (document.hidden) {
    clearInterval(statusTimer); statusTimer = null;
  } else {
    markActivity();
    pollStatus();
    restartStatusPoll(loaded ? POLL_IDLE : POLL_CONNECT);
  }
});

window.addEventListener('online', function () {
  if (stopped) return;
  setStatus('связь восстановлена');
  pollStatus();
  if (!loaded) connect();
});
window.addEventListener('offline', function () { if (!stopped) setStatus('нет сети'); });

window.addEventListener('beforeunload', function () {
  stopped = true;
  stopTimers();
});

/* ---------------- старт ---------------- */
if (elTimer) elTimer.textContent = '--:--';
if (elPlan) { elPlan.textContent = planName(plan); elPlan.className = planClass(plan); }
syncFsLabel();

pollStatus();
connect();
countdownTimer = setInterval(tickCountdown, 1000);
keepaliveTimer = setInterval(keepalive, KEEPALIVE_EVERY);
restartStatusPoll(POLL_CONNECT);
})();
