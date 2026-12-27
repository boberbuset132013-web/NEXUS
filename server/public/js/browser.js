/* NEXUS — оболочка браузерной сессии (server/src/sessions.js v0.3).
   Контракт:
     POST   /api/session            → { sessionId(32hex), plan, durationMin, shellUrl, vncUrl }
     GET    /api/session/:id        → { sessionId, plan, createdAt, expiresInSec }
     DELETE /api/session/:id        → { ok:true }
     поток: /s/:id/vnc.html  +  WS /s/:id/websockify
     доступ: HttpOnly-cookie nexus_tok_<id> (Path=/s/<id>) + cookie владельца.
   Страница самодостаточна: без sid предлагает запустить сессию, а не тупик. */
(function () {
'use strict';
if (window.__NEXUS_SHELL__) return;
window.__NEXUS_SHELL__ = true;

/* ---------------- DOM ---------------- */
var $ = function (id) { return document.getElementById(id); };
var frame = $('vnc-frame'), wrap = $('vnc-wrap');
var addressForm = $('address-form'), addressInput = $('address-input');
var btnBack = $('btn-back'), btnForward = $('btn-forward'), btnReload = $('btn-page-reload');
var screenCtx = frame && frame.getContext ? frame.getContext('2d') : null;
var screenTimer = null, screenBusy = false;
var overlay = $('vnc-overlay'), ovArt = $('ov-art'), ovIcon = $('ov-icon'), ovSpin = $('ov-spin');
var ovTitle = $('ov-title'), ovText = $('ov-text'), ovErr = $('ov-err');
var ovSteps = $('ov-steps'), step1 = $('step-1'), step2 = $('step-2'), step3 = $('step-3');
var ovPrimary = $('ov-primary'), ovPrimaryLabel = $('ov-primary-label'), ovSecondary = $('ov-secondary');
var ovHint = $('ov-hint'), ovHintText = $('ov-hint-text');
var elPlan = $('shell-plan'), elTimer = $('shell-timer'), elStatus = $('shell-status'), stateDot = $('state-dot');
var sidChip = $('sid-chip'), sidShort = $('sid-short'), btnCopySid = $('btn-copy-sid');
var adBox = $('shell-ad'), adBody = $('ad-body');
var btnRe = $('btn-reconnect'), btnFs = $('btn-fullscreen'), fsLabel = $('fs-label');
var btnEnd = $('btn-end'), endLabel = $('end-label');
var toastEl = $('nx-toast');

/* ---------------- иконки оверлея ---------------- */
var ICONS = {
  browser: '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  check: '<path d="M21.8 10A10 10 0 1 1 17 3.34"/><path d="m9 11 3 3L22 4"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  plug: '<path d="M9 2v6"/><path d="M15 2v6"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v5"/>'
};

/* ---------------- состояние ---------------- */
var rawSid = (new URLSearchParams(location.search).get('sid') || '').toLowerCase().trim();
var sid = /^[a-f0-9]{32}$/.test(rawSid) ? rawSid : '';
var stopped = false, loaded = false, connecting = false, launching = false;
var plan = 'free', expiresAt = 0, attempts = 0, lastActivity = Date.now();
var statusTimer = null, countdownTimer = null, keepaliveTimer = null, loadWatchdog = null, retryTimer = null;
var primaryAction = null;

var POLL_IDLE = 15000, POLL_CONNECT = 3000, KEEPALIVE_EVERY = 60000, ACTIVE_WINDOW = 300000;

/* ---------------- утилиты ---------------- */
function planName(k) { return { free: 'Free', pro: 'Pro', proplus: 'Pro+' }[k] || k || 'Free'; }
function planClass(k) { return 'pill ' + (k === 'pro' ? 'pill-pro' : k === 'proplus' ? 'pill-proplus' : 'pill-free'); }
function two(n) { return ('0' + n).slice(-2); }
function fmt(sec) {
  sec = Math.max(0, Math.floor(sec));
  var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h > 0 ? h + ':' + two(m) + ':' + two(s) : two(m) + ':' + two(s);
}
function setStatus(text, kind) {
  if (elStatus) elStatus.textContent = text;
  if (stateDot) stateDot.className = 'state-dot' + (kind ? ' ' + kind : '');
}
function markActivity() { lastActivity = Date.now(); }
function toast(msg) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(function () { toastEl.classList.remove('on'); }, 2200);
}
function stopTimers() {
  clearInterval(statusTimer); statusTimer = null;
  clearInterval(countdownTimer); countdownTimer = null;
  clearInterval(keepaliveTimer); keepaliveTimer = null;
  clearTimeout(loadWatchdog); loadWatchdog = null;
  clearTimeout(retryTimer); retryTimer = null;
}
function restartStatusPoll(ms) {
  clearInterval(statusTimer);
  statusTimer = setInterval(function () { if (!document.hidden && !stopped) pollStatus(); }, ms);
}
function setSteps(n) {
  if (!ovSteps) return;
  ovSteps.classList.remove('hidden');
  [step1, step2, step3].forEach(function (el, i) { if (el) el.classList.toggle('on', i < n); });
}

/* Единый рендер оверлея: ровно одна главная кнопка + одна ссылка. Дублей нет. */
function renderOverlay(o) {
  o = o || {};
  if (overlay) overlay.classList.remove('off');
  if (ovArt) ovArt.className = 'vnc-art' + (o.tone ? ' ' + o.tone : '');
  if (o.spin) {
    if (ovIcon) ovIcon.classList.add('hidden');
    if (ovSpin) ovSpin.classList.remove('hidden');
  } else {
    if (ovSpin) ovSpin.classList.add('hidden');
    if (ovIcon) { ovIcon.classList.remove('hidden'); ovIcon.innerHTML = ICONS[o.icon || 'browser']; }
  }
  if (ovTitle) ovTitle.textContent = o.title || '';
  if (ovText) ovText.textContent = o.text || '';
  if (ovErr) {
    if (o.error) { ovErr.textContent = o.error; ovErr.classList.remove('hidden'); }
    else { ovErr.textContent = ''; ovErr.classList.add('hidden'); }
  }
  if (o.steps) setSteps(o.steps); else if (ovSteps) ovSteps.classList.add('hidden');

  primaryAction = o.onPrimary || null;
  if (ovPrimary) {
    if (o.primaryLabel) {
      ovPrimary.classList.remove('hidden');
      ovPrimary.disabled = !!o.primaryDisabled;
      ovPrimary.classList.toggle('loading', !!o.primaryBusy);
      if (ovPrimaryLabel) ovPrimaryLabel.textContent = o.primaryLabel;
    } else {
      ovPrimary.classList.add('hidden');
    }
  }
  if (ovSecondary) {
    if (o.secondaryLabel) {
      ovSecondary.classList.remove('hidden');
      ovSecondary.setAttribute('href', o.secondaryHref || '/');
      ovSecondary.innerHTML = '<span class="btn-in">' + o.secondaryLabel + '</span>';
    } else {
      ovSecondary.classList.add('hidden');
    }
  }
  if (ovHint) {
    if (o.hint) { ovHint.classList.remove('hidden'); if (ovHintText) ovHintText.textContent = o.hint; }
    else ovHint.classList.add('hidden');
  }
  if (!o.spin && ovPrimary && !ovPrimary.classList.contains('hidden') && !o.primaryBusy) {
    setTimeout(function () { try { ovPrimary.focus({ preventScroll: true }); } catch (e) {} }, 60);
  }
}
function hideOverlay() { if (overlay) overlay.classList.add('off'); }

function setBarActive(on) {
  if (btnRe) btnRe.disabled = !on;
  if (btnFs) btnFs.disabled = !on;
}
function setBarStopped() {
  if (btnRe) btnRe.disabled = true;
  if (btnFs) btnFs.disabled = true;
  if (btnEnd) {
    btnEnd.classList.remove('btn-danger');
    btnEnd.classList.add('btn-ghost');
    btnEnd.disabled = false;
  }
  if (endLabel) endLabel.textContent = 'На главную';
}

/* ---------------- API ---------------- */
function api(method) {
  return fetch('/api/session/' + encodeURIComponent(sid), {
    method: method || 'GET', credentials: 'same-origin', cache: 'no-store',
    headers: { accept: 'application/json' }
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (data) {
      if (!r.ok) { var e = new Error(data && data.error ? data.error : 'HTTP ' + r.status); e.status = r.status; throw e; }
      return data;
    });
  });
}
function keepalive() {
  if (stopped || !sid || document.hidden) return;
  if (Date.now() - lastActivity > ACTIVE_WINDOW) return;
  fetch('/api/session/' + encodeURIComponent(sid) + '/heartbeat', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ active: true }) }).catch(function () {});
}
function probeStream() {
  return fetch('/s/' + sid + '/vnc.html', { method: 'GET', credentials: 'same-origin', cache: 'no-store' })
    .then(function (r) {
      if (!r.ok) { var e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
      return true;
    });
}

/* ---------------- запуск новой сессии ---------------- */
function launch() {
  if (launching) return;
  launching = true;
  markActivity();
  renderOverlay({
    spin: true, steps: 1,
    title: 'Создаю сессию…',
    text: 'Запускаю локальный Chromium. Первый запуск может занять несколько секунд.',
    primaryLabel: 'Создаю…', primaryBusy: true, primaryDisabled: true,
    secondaryLabel: 'Отмена', secondaryHref: '/'
  });
  setStatus('создание сессии…', 'wait');

  fetch('/api/session', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: '{}'
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (data) {
      if (!r.ok) { var e = new Error(data && data.error ? data.error : 'HTTP ' + r.status); e.status = r.status; throw e; }
      return data;
    });
  }).then(function (s) {
    var dest = s && (s.shellUrl || s.url);
    if (!dest) throw new Error('Сервер не вернул адрес сессии.');
    setStatus('сессия готова', 'live');
    renderOverlay({
      spin: true, steps: 2, title: 'Сессия готова', text: 'Открываю поток…',
      primaryLabel: 'Открываю…', primaryBusy: true, primaryDisabled: true
    });
    location.assign(dest);
  }).catch(function (e) {
    launching = false;
    setStatus('не удалось запустить', 'bad');
    var msg = e && e.message ? e.message : 'неизвестная ошибка';
    if (e.status === 429) {
      renderOverlay({
        icon: 'alert', tone: 'err', title: 'Лимит сессий',
        text: 'У вас уже есть активная сессия. Завершите её в кабинете или повысьте тариф.',
        error: msg, primaryLabel: 'Открыть кабинет',
        onPrimary: function () { location.assign('/account.html'); },
        secondaryLabel: 'На главную', secondaryHref: '/'
      });
    } else if (e.status === 503) {
      renderOverlay({
        icon: 'plug', tone: 'err', title: 'Сервер сессий недоступен',
        text: 'Бэкенд не смог запустить локальный Chromium. Проверьте сообщение сервера и путь к Chrome.',
        error: msg, primaryLabel: 'Попробовать снова', onPrimary: launch,
        secondaryLabel: 'На главную', secondaryHref: '/',
        hint: 'Локально: npm start из папки server'
      });
    } else if (!e.status) {
      renderOverlay({
        icon: 'plug', tone: 'err', title: 'Нет связи с сервером',
        text: 'Похоже, сайт открыт без Node.js-бэкенда. Запустите сервер NEXUS и повторите.',
        error: msg, primaryLabel: 'Попробовать снова', onPrimary: launch,
        secondaryLabel: 'На главную', secondaryHref: '/',
        hint: 'Проверка: откройте /api/health — должен вернуть {"ok":true}'
      });
    } else {
      renderOverlay({
        icon: 'alert', tone: 'err', title: 'Не удалось создать сессию',
        text: 'Сервер вернул ошибку. Подробности ниже — они помогут понять причину.',
        error: msg, primaryLabel: 'Попробовать снова', onPrimary: launch,
        secondaryLabel: 'На главную', secondaryHref: '/'
      });
    }
  });
}

/* ---------------- локальный screenshot-поток ---------------- */
function stopScreenPolling() {
  clearTimeout(screenTimer); screenTimer = null; screenBusy = false;
}
function drawScreenshot(data) {
  return new Promise(function (resolve, reject) {
    var img = new Image();
    img.onload = function () {
      if (!frame || !screenCtx) return resolve();
      if (frame.width !== img.naturalWidth || frame.height !== img.naturalHeight) {
        frame.width = img.naturalWidth; frame.height = img.naturalHeight;
      }
      screenCtx.drawImage(img, 0, 0, frame.width, frame.height);
      resolve();
    };
    img.onerror = reject;
    img.src = 'data:image/jpeg;base64,' + data.image;
  });
}
function pollScreenshot() {
  if (stopped || !sid || screenBusy) return;
  screenBusy = true;
  fetch('/api/session/' + encodeURIComponent(sid) + '/screenshot?q=55', {
    credentials: 'same-origin', cache: 'no-store'
  }).then(function (r) {
    if (r.status === 204) return null;
    return r.json().catch(function () { return {}; }).then(function (data) {
      if (!r.ok) { var e = new Error(data.error || ('HTTP ' + r.status)); e.status = r.status; throw e; }
      return data;
    });
  }).then(function (data) {
    if (!data || stopped) return;
    if (addressInput && data.url && document.activeElement !== addressInput) addressInput.value = data.url;
    return drawScreenshot(data).then(function () {
      if (!loaded) {
        loaded = true; connecting = false; attempts = 0;
        clearTimeout(loadWatchdog); clearTimeout(retryTimer);
        hideOverlay(); setBarActive(true); setStatus('активна', 'live');
        restartStatusPoll(POLL_IDLE); markActivity();
      }
    });
  }).catch(function (e) {
    if (stopped) return;
    if (e.status === 403) failForbidden();
    else if (e.status === 404) failGone();
    else if (!loaded && ovText) ovText.textContent = 'Не удалось получить изображение: ' + e.message;
  }).finally(function () {
    screenBusy = false;
    if (!stopped) screenTimer = setTimeout(pollScreenshot, loaded ? 180 : 500);
  });
}
function postInput(action) {
  if (!sid || stopped || !loaded) return Promise.resolve();
  return fetch('/api/session/' + encodeURIComponent(sid) + '/input', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(action)
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (data) {
      if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
      return data;
    });
  }).catch(function (e) { toast('Ввод не отправлен: ' + e.message); });
}
function connect() {
  if (stopped || !sid) return;
  stopScreenPolling();
  connecting = true; loaded = false; attempts++;
  setBarActive(false); setStatus('подключение…', 'wait');
  renderOverlay({
    spin: true, steps: 2, title: 'Подключаю Chromium…',
    text: 'Получаю изображение браузера и подключаю управление.',
    secondaryLabel: 'Завершить сессию', secondaryHref: '#end'
  });
  pollScreenshot();
  clearTimeout(loadWatchdog);
  loadWatchdog = setTimeout(function () {
    if (!loaded && !stopped && attempts < 4) {
      attempts = 0; connect();
    }
  }, 12000);
}
if (addressForm && addressInput) {
  addressForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var value = addressInput.value.trim();
    if (value) postInput({ action: 'navigate', url: value });
    try { frame.focus(); } catch (err) {}
  });
}
if (btnBack) btnBack.addEventListener('click', function () { postInput({ action: 'back' }); });
if (btnForward) btnForward.addEventListener('click', function () { postInput({ action: 'forward' }); });
if (btnReload) btnReload.addEventListener('click', function () { postInput({ action: 'reload' }); });
if (frame) {
  frame.tabIndex = 0;
  frame.addEventListener('pointerdown', function (e) {
    if (!loaded) return;
    frame.focus(); markActivity();
    var rect = frame.getBoundingClientRect();
    var scale = Math.min(rect.width / frame.width, rect.height / frame.height);
    var shownW = frame.width * scale, shownH = frame.height * scale;
    var offsetX = (rect.width - shownW) / 2, offsetY = (rect.height - shownH) / 2;
    var x = (e.clientX - rect.left - offsetX) / scale;
    var y = (e.clientY - rect.top - offsetY) / scale;
    if (x < 0 || y < 0 || x > frame.width || y > frame.height) return;
    postInput({ action: 'click', x: Math.round(x), y: Math.round(y), button: e.button === 2 ? 'right' : 'left' });
  });
  frame.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  frame.addEventListener('wheel', function (e) {
    e.preventDefault(); postInput({ action: 'wheel', delta_x: e.deltaX, delta_y: e.deltaY });
  }, { passive: false });
  frame.addEventListener('keydown', function (e) {
    if (!loaded) return;
    e.preventDefault();
    if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
      postInput({ action: 'type', text: e.key });
    } else {
      postInput({ action: 'key', key: ({ ' ':'Space', 'ArrowUp':'ArrowUp', 'ArrowDown':'ArrowDown', 'ArrowLeft':'ArrowLeft', 'ArrowRight':'ArrowRight', 'Escape':'Escape', 'Backspace':'Backspace', 'Delete':'Delete', 'Tab':'Tab', 'Enter':'Enter' })[e.key] || e.key, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, meta: e.metaKey });
    }
  });
}
/* ---------------- терминальные состояния ---------------- */
function terminal(o) {
  stopped = true; connecting = false;
  stopTimers();
  setBarStopped();
  stopScreenPolling();
  try { if (screenCtx) screenCtx.clearRect(0, 0, frame.width, frame.height); } catch (e) {}
  renderOverlay(o);
}
function failForbidden() {
  setStatus('нет доступа', 'bad');
  terminal({
    icon: 'lock', tone: 'err', title: 'Нет доступа к сессии',
    text: 'Сессия принадлежит другому аккаунту или гостю. Войдите тем же способом либо создайте новую.',
    primaryLabel: 'Запустить новую сессию', onPrimary: relaunch,
    secondaryLabel: 'В кабинет', secondaryHref: '/account.html'
  });
}
function failGone() {
  setStatus('завершена', 'bad');
  terminal({
    icon: 'clock', tone: 'err', title: 'Сессия завершена',
    text: 'Сервер остановил браузерную сессию: истёк лимит времени или бездействие.',
    primaryLabel: 'Запустить новую сессию', onPrimary: relaunch,
    secondaryLabel: 'На главную', secondaryHref: '/'
  });
}
function relaunch() {
  stopped = false; loaded = false; sid = '';
  if (sidChip) sidChip.classList.add('hidden');
  if (elTimer) { elTimer.textContent = '--:--'; elTimer.classList.remove('warn-ttl'); }
  if (btnEnd) { btnEnd.classList.add('btn-danger'); btnEnd.classList.remove('btn-ghost'); }
  if (endLabel) endLabel.textContent = 'Завершить';
  expiresAt = 0; attempts = 0;
  history.replaceState(null, '', '/browser.html');
  launch();
}

/* ---------------- статус и таймер ---------------- */
function applyStatus(st) {
  if (st.plan) {
    plan = st.plan;
    if (elPlan) { elPlan.textContent = planName(plan); elPlan.className = planClass(plan); }
    if (adBox) adBox.style.display = plan === 'free' ? '' : 'none';
    if (adBody && plan === 'free') adBody.innerHTML = 'Место для рекламного блока · <a href="/#plans">Pro убирает рекламу</a>';
  }
  if (typeof st.expiresInSec === 'number') { expiresAt = Date.now() + st.expiresInSec * 1000; tickCountdown(); }
}
function pollStatus() {
  if (stopped || !sid) return;
  api('GET').then(function (st) {
    applyStatus(st);
    if (loaded) setStatus('активна', 'live');
    else if (!connecting) setStatus('ожидание потока…', 'wait');
  }).catch(function (e) {
    if (e.status === 404) failGone();
    else if (e.status === 403) failForbidden();
    else setStatus('нет связи, повторяю…', 'wait');
  });
}
function tickCountdown() {
  if (!expiresAt || !elTimer) return;
  var left = Math.round((expiresAt - Date.now()) / 1000);
  elTimer.textContent = fmt(left);
  elTimer.classList.toggle('warn-ttl', left <= 120);
  if (left <= 0) {
    setStatus('время истекло', 'bad');
    terminal({
      icon: 'clock', tone: 'err', title: 'Время истекло',
      text: 'Лимит тарифа ' + planName(plan) + ' исчерпан. Запустите новую сессию.',
      primaryLabel: 'Запустить новую сессию', onPrimary: relaunch,
      secondaryLabel: 'Тарифы', secondaryHref: '/#plans'
    });
  } else if (left === 120) setStatus('осталось 2 минуты', 'wait');
}

/* ---------------- обработчики ---------------- */
if (ovPrimary) ovPrimary.addEventListener('click', function () {
  if (typeof primaryAction === 'function') primaryAction();
});
if (ovSecondary) ovSecondary.addEventListener('click', function (e) {
  if (ovSecondary.getAttribute('href') === '#end') { e.preventDefault(); endSession(); }
});
if (btnRe) btnRe.addEventListener('click', function () {
  if (stopped || !sid) return;
  attempts = 0; connect();
});
if (btnFs) btnFs.addEventListener('click', function () {
  var target = wrap || frame;
  var fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (!fsEl) {
    var req = target.requestFullscreen || target.webkitRequestFullscreen;
    if (req) { try { req.call(target); } catch (e) {} }
  } else {
    var exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) { try { exit.call(document); } catch (e) {} }
  }
});
function syncFsLabel() {
  var on = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  if (fsLabel) fsLabel.textContent = on ? 'Свернуть' : 'Весь экран';
  if (btnFs) btnFs.title = on ? 'Выйти из полного экрана' : 'Во весь экран';
}
document.addEventListener('fullscreenchange', syncFsLabel);
document.addEventListener('webkitfullscreenchange', syncFsLabel);

function endSession() {
  if (!sid) { location.assign('/'); return; }
  if (!confirm('Завершить сессию? Контейнер и все его данные будут удалены.')) return;
  if (btnEnd) btnEnd.disabled = true;
  setStatus('завершаю…', 'wait');
  api('DELETE').then(function () {
    setStatus('завершена', '');
    terminal({
      icon: 'check', tone: 'ok', title: 'Сессия завершена',
      text: 'Браузерная сессия завершена. Можно запустить новую — она будет чистой.',
      primaryLabel: 'Запустить новую сессию', onPrimary: relaunch,
      secondaryLabel: 'На главную', secondaryHref: '/'
    });
  }).catch(function (e) {
    if (btnEnd) btnEnd.disabled = false;
    if (e.status === 404) { failGone(); return; }
    alert('Не удалось завершить сессию: ' + e.message);
    setStatus(loaded ? 'активна' : 'подключение…', loaded ? 'live' : 'wait');
  });
}
if (btnEnd) btnEnd.addEventListener('click', function () {
  if (stopped && !sid) { location.assign('/'); return; }
  endSession();
});

if (btnCopySid) btnCopySid.addEventListener('click', function () {
  var text = sid || rawSid;
  if (!text) return;
  var done = function () { toast('ID сессии скопирован'); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
  else fallback();
  function fallback() {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('Не удалось скопировать'); }
    ta.remove();
  }
});

['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (evt) {
  window.addEventListener(evt, markActivity, { passive: true });
});
if (wrap) wrap.addEventListener('pointerdown', function () { markActivity(); try { frame.focus(); } catch (e) {} });
window.addEventListener('focus', function () { markActivity(); if (!stopped && sid) pollStatus(); });
document.addEventListener('visibilitychange', function () {
  if (stopped) return;
  if (document.hidden) { clearInterval(statusTimer); statusTimer = null; }
  else { markActivity(); if (sid) { pollStatus(); restartStatusPoll(loaded ? POLL_IDLE : POLL_CONNECT); } }
});
window.addEventListener('online', function () {
  if (stopped || !sid) return;
  setStatus('связь восстановлена', 'wait'); pollStatus(); if (!loaded) connect();
});
window.addEventListener('offline', function () { if (!stopped) setStatus('нет сети', 'bad'); });
window.addEventListener('beforeunload', function () { stopped = true; stopTimers(); });

/* ---------------- инициализация ---------------- */
if (elPlan) { elPlan.textContent = planName(plan); elPlan.className = planClass(plan); }
syncFsLabel();
setBarActive(false);

if (sid) {
  if (sidChip) sidChip.classList.remove('hidden');
  if (sidShort) sidShort.textContent = sid.slice(0, 8) + '…' + sid.slice(-4);
  countdownTimer = setInterval(tickCountdown, 1000);
  keepaliveTimer = setInterval(keepalive, KEEPALIVE_EVERY);
  pollStatus();
  connect();
} else {
  setStatus(rawSid ? 'неверная ссылка' : 'готов к запуску', rawSid ? 'bad' : '');
  if (btnEnd) { btnEnd.classList.add('btn-danger'); }
  renderOverlay({
    icon: 'play',
    title: rawSid ? 'Ссылка на сессию некорректна' : 'Удалённый браузер',
    text: rawSid
      ? 'Адрес сессии повреждён или устарел. Запустите новую — это займёт до двух минут при первом старте.'
      : 'Chromium работает в изолированном контейнере на сервере. Вы управляете им прямо здесь — с компьютера или телефона.',
    primaryLabel: 'Запустить браузер', onPrimary: launch,
    secondaryLabel: 'На главную', secondaryHref: '/',
    hint: 'Free: 1 сессия · 1 час · 1280×800'
  });
}
})();
