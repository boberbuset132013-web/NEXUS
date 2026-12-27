/* NEXUS — проводка лендинга.
   Работает в двух режимах: LIVE (есть бэкенд) и DEMO (статика без сервера).
   Режим определяется один раз при старте, кнопки не падают ни в одном из них.
   Free → демо-браузер с рекламой, Pro/Plus → реальная сессия (или демо-fallback). */
(function () {
'use strict';
if (window.__NEXUS_APP__) return;
window.__NEXUS_APP__ = true;

var LS_PLAN = 'nexus-demo-plan';
var LS_PURCHASES = 'nexus-purchases';
var LS_ME = 'nx_me';
var LS_TOKEN = 'nx_token';

var PLAN_NAMES = { free: 'Free', pro: 'Pro', proplus: 'Plus' };
var PLAN_PRICES = { free: 0, pro: 200, proplus: 399 };

function ready(fn) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true });
  else fn();
}
function loadScript(src) {
  return new Promise(function (resolve, reject) {
    var s = document.createElement('script');
    s.src = src; s.onload = resolve;
    s.onerror = function () { reject(new Error('Не удалось загрузить ' + src)); };
    document.head.appendChild(s);
  });
}
function lsGet(k, fb) { try { var v = localStorage.getItem(k); return v === null ? fb : JSON.parse(v); } catch (e) { return fb; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
function rid(p) { return p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

ready(async function () {
  var $ = function (id) { return document.getElementById(id); };
  var heroActions = document.querySelector('.hero-actions');
  var plansGrid = $('plans-grid');

  /* ---------- плашки статуса (дизайн-система: .notice) ---------- */
  function makeNotice(id) {
    var el = document.createElement('div');
    el.className = 'notice hidden';
    el.id = id;
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    return el;
  }
  var actionNotice = null, planNotice = null;
  if (heroActions) { actionNotice = makeNotice('nexus-action-status'); heroActions.insertAdjacentElement('afterend', actionNotice); }
  if (plansGrid) { planNotice = makeNotice('nexus-plan-status'); plansGrid.insertAdjacentElement('afterend', planNotice); }

  function say(el, text, isWarn) {
    if (!el) return;
    if (!text) { el.textContent = ''; el.classList.add('hidden'); el.classList.remove('notice-warn'); return; }
    el.textContent = text;
    el.classList.toggle('notice-warn', !!isWarn);
    el.classList.remove('hidden');
  }

  /* ---------- занятость кнопки: спиннер, разметка не ломается ---------- */
  function setBusy(btn, on) {
    if (!btn) return;
    btn.classList.toggle('loading', !!on);
    btn.disabled = !!on;
    btn.setAttribute('aria-busy', on ? 'true' : 'false');
  }

  /* ---------- определяем режим один раз ---------- */
  var N = null, LIVE = false;
  try {
    if (!window.NEXUS) await loadScript('/js/common.js');
    N = window.NEXUS || null;
  } catch (e) { N = null; }

  if (N) {
    try {
      var probe = await fetch('/api/me', { credentials: 'include', cache: 'no-store' });
      LIVE = probe.ok;
    } catch (e) { LIVE = false; }
  }

  /* ---------- текущий тариф ---------- */
  function currentPlan() {
    var me = N && N.state && N.state.me;
    if (LIVE && me && me.plan) return me.plan;
    return lsGet(LS_PLAN, 'free');
  }
  function currentUser() {
    var me = N && N.state && N.state.me;
    return (me && me.user) || null;
  }

  /* ---------- метка текущего тарифа ---------- */
  function markCurrentPlan() {
    if (!plansGrid) return;
    plansGrid.querySelectorAll('.plan-current-tag').forEach(function (t) { t.remove(); });
    var key = currentPlan();
    var card = plansGrid.querySelector('[data-plan-card="' + key + '"]');
    var head = card && card.querySelector('.plan-head');
    if (head) {
      var tag = document.createElement('div');
      tag.className = 'plan-current-tag';
      tag.textContent = 'Ваш текущий тариф';
      head.insertAdjacentElement('afterend', tag);
    }
    plansGrid.querySelectorAll('button[data-plan]').forEach(function (b) {
      var isCurrent = b.dataset.plan === key;
      b.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
      var label = b.querySelector('.btn-in');
      if (!label) return;
      if (isCurrent) label.textContent = 'Текущий тариф';
      else if (b.dataset.plan === 'free') label.textContent = 'Начать бесплатно';
      else label.textContent = 'Выбрать ' + PLAN_NAMES[b.dataset.plan];
    });
  }

  /* ---------- шапка: аватар / войти ---------- */
  function syncAccountLink() {
    var slot = $('nav-right');
    if (!slot) return;
    var user = currentUser();
    if (user) {
      var label = String(user.name || user.email || 'Аккаунт').replace(/[<>&"]/g, '');
      var initial = (label.trim()[0] || 'U').toUpperCase();
      slot.innerHTML = '<a class="avatar" href="/account.html" id="user-avatar" aria-label="Личный кабинет" title="' + label + '">' +
        (user.picture ? '<img src="' + user.picture + '" alt="">' : '<span>' + initial + '</span>') + '</a>';
      return;
    }
    if (LIVE && N && N.openLoginModal) {
      slot.innerHTML = '<button class="btn btn-ghost" type="button" id="user-avatar"><span class="btn-in">Войти</span></button>';
      var b = $('user-avatar');
      if (b) b.addEventListener('click', N.openLoginModal);
      return;
    }
    // DEMO: аватар-гость ведёт в кабинет
    if (!$('user-avatar')) {
      slot.innerHTML = '<a class="avatar" href="/account.html" id="user-avatar" aria-label="Личный кабинет" title="Гость"><span>N</span></a>';
    } else {
      var av = $('user-avatar');
      if (av.tagName !== 'A') {
        av.style.cursor = 'pointer';
        av.addEventListener('click', function () { location.assign('/account.html'); });
      }
    }
  }

  async function refreshAccount() {
    if (LIVE && N && N.loadMe) {
      try { await N.loadMe(true); } catch (e) { /* остаёмся гостем */ }
    }
    syncAccountLink();
    markCurrentPlan();
  }

  /* ---------- запуск браузера ---------- */
  async function startBrowser(button) {
    if (button && (button.disabled || button.classList.contains('loading'))) return;
    var plan = currentPlan();

    // Free всегда идёт в демо-вид с рекламой — это основа монетизации
    if (plan === 'free') {
      setBusy(button, true);
      say(actionNotice, 'Открываю браузер в бесплатном режиме…');
      setTimeout(function () { location.assign('/browser.html?mode=free'); }, 420);
      return;
    }

    // Pro/Plus: пробуем реальную сессию
    if (!LIVE) {
      setBusy(button, true);
      say(actionNotice, 'Сервер сессий ещё не развёрнут — открываю демо-вид браузера.', true);
      setTimeout(function () { location.assign('/browser.html?mode=demo&plan=' + plan); }, 700);
      return;
    }

    setBusy(button, true);
    say(actionNotice, 'Создаю изолированную сессию Chromium… Первый запуск может занять до двух минут.');
    try {
      var session = await N.api('/api/session', { method: 'POST', body: '{}' });
      var dest = session && (session.url || session.shellUrl);
      if (!dest) throw new Error('Сервер не вернул адрес сессии.');
      say(actionNotice, 'Сессия готова. Перенаправляю…');
      location.assign(dest);
    } catch (err) {
      var msg = err && err.message ? err.message : 'неизвестная ошибка';
      if (/429|лимит/i.test(msg)) {
        say(actionNotice, msg + ' Завершите активную сессию в кабинете или повысьте тариф.', true);
      } else {
        say(actionNotice, 'Не удалось запустить сессию: ' + msg + '. Открываю демо-вид.', true);
        setTimeout(function () { location.assign('/browser.html?mode=demo&plan=' + plan); }, 1200);
      }
      setBusy(button, false);
    }
  }

  /* ---------- покупка тарифа ---------- */
  async function purchase(button, plan) {
    if (button && (button.disabled || button.classList.contains('loading'))) return;
    if (plan === currentPlan()) {
      say(planNotice, 'Тариф ' + PLAN_NAMES[plan] + ' уже активен.');
      return;
    }
    setBusy(button, true);
    say(planNotice, 'Проверяю доступность тарифа ' + PLAN_NAMES[plan] + '…');

    if (!LIVE) {
      lsSet(LS_PLAN, plan);
      var list = lsGet(LS_PURCHASES, []);
      list.unshift({
        id: rid('pay'), plan: plan, sum: PLAN_PRICES[plan],
        status: 'demo', provider: 'NEXUS Demo', date: Date.now()
      });
      lsSet(LS_PURCHASES, list);
      if (N && N.demoSetPlan) N.demoSetPlan(plan);
      markCurrentPlan();
      say(planNotice, 'Демо-тариф ' + PLAN_NAMES[plan] + ' активирован: деньги не списывались, платёжная система ещё не подключена. Выбор сохранён на этом устройстве.');
      setBusy(button, false);
      return;
    }

    var user = currentUser();
    if (!user) {
      try { await N.loadMe(true); user = currentUser(); } catch (e) {}
    }
    if (!user) {
      setBusy(button, false);
      say(planNotice, 'Войдите, чтобы привязать тариф к аккаунту.');
      N.openLoginModal();
      return;
    }

    try {
      var result = await N.api('/api/billing/purchase', { method: 'POST', body: JSON.stringify({ plan: plan }) });
      await N.loadMe(true);
      markCurrentPlan();
      say(planNotice, result && result.demo
        ? 'Демо-тариф ' + PLAN_NAMES[plan] + ' активирован. Деньги не списывались.'
        : 'Тариф ' + PLAN_NAMES[plan] + ' активен.');
    } catch (err) {
      say(planNotice, (err && err.message) || 'Платный тариф пока недоступен: платёжная система не подключена.', true);
    } finally {
      setBusy(button, false);
    }
  }

  /* ---------- привязки ---------- */
  ['btn-start-browser', 'btn-cta-start'].forEach(function (id) {
    var b = $(id);
    if (b) b.addEventListener('click', function () { startBrowser(b); });
  });

  if (plansGrid) {
    plansGrid.addEventListener('click', function (ev) {
      var b = ev.target.closest('button[data-plan]');
      if (!b) return;
      var plan = b.dataset.plan;
      if (plan === 'free') { startBrowser(b); return; }
      purchase(b, plan);
    });
  }

  // поиск в мокапе запускает тот же сценарий
  var mockSearch = document.querySelector('.mockup-search .search-go');
  if (mockSearch) mockSearch.addEventListener('click', function () { startBrowser(mockSearch); });

  /* ---------- синхронизация между вкладками и после OAuth ---------- */
  window.addEventListener('focus', refreshAccount);
  window.addEventListener('storage', function (e) {
    if (e.key === LS_PLAN || e.key === LS_ME || e.key === LS_TOKEN) refreshAccount();
  });
  if (N && N.on) N.on(function () { refreshAccount(); });

  /* ---------- старт ---------- */
  await refreshAccount();

  if (!LIVE) {
    // один раз за сессию объясняем режим, без навязчивости
    try {
      if (!sessionStorage.getItem('nexus-mode-hint')) {
        sessionStorage.setItem('nexus-mode-hint', '1');
        setTimeout(function () {
          say(actionNotice, 'Сайт работает в демо-режиме: интерфейс полностью живой, сервер сессий пока не развёрнут.');
        }, 1400);
      }
    } catch (e) {}
  }
});
})();
