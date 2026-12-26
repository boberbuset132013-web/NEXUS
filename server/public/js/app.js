/* NEXUS — проводка лендинга: запуск сессии, тарифы, аккаунт, демо-режим.
   Все кнопки имеют видимую обратную связь: спиннер (.btn.loading),
   плашки-статусы (.notice / .notice-warn), перестановка метки текущего
   тарифа. Без бэкенда сайт честно уходит в демо-режим вместо мёртвых кнопок. */
(function () {
'use strict';
if (window.__NEXUS_APP__) return;
window.__NEXUS_APP__ = true;

function ready(fn) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true });
  else fn();
}
function loadScript(src) {
  return new Promise(function (resolve, reject) {
    var s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = function () { reject(new Error('Не удалось загрузить ' + src)); };
    document.head.appendChild(s);
  });
}

ready(async function () {
  var $ = function (id) { return document.getElementById(id); };
  var heroActions = document.querySelector('.hero-actions');
  var plansGrid = document.getElementById('plans-grid');

  /* ---------- плашки статуса (role=status, скрыты пока пустые) ---------- */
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

  /* ---------- занятость кнопки: спиннер + блокировка ---------- */
  function setBusy(btn, on) {
    if (!btn) return;
    btn.classList.toggle('loading', !!on);
    btn.disabled = !!on;
    btn.setAttribute('aria-busy', on ? 'true' : 'false');
  }

  /* ---------- бэкенд или демо ---------- */
  var N = null, demo = false;
  try {
    if (!window.NEXUS) await loadScript('/js/common.js');
    N = window.NEXUS || null;
  } catch (e) { N = null; }
  demo = !N;

  var DEMO_PLAN_KEY = 'nexus-demo-plan';
  function demoPlan() { try { return localStorage.getItem(DEMO_PLAN_KEY) || 'free'; } catch (e) { return 'free'; } }
  function setDemoPlan(p) { try { localStorage.setItem(DEMO_PLAN_KEY, p); } catch (e) {} }
  function planName(p) { return { free: 'Free', pro: 'Pro', proplus: 'Plus' }[p] || p; }

  /* ---------- аккаунт в шапке ---------- */
  function syncAccountLink() {
    var slot = $('nav-right');
    if (!slot) return;
    var me = N && N.state && N.state.me;
    if (me && me.user) {
      var label = (me.user.name || me.user.email || 'Аккаунт').replace(/[<>&"]/g, '');
      slot.innerHTML = '<a class="avatar" href="/account.html" id="user-avatar" aria-label="Личный кабинет" title="' + label + '"><span>' + ((label.trim()[0] || 'U').toUpperCase()) + '</span></a>';
    } else if (N) {
      slot.innerHTML = '<button class="btn btn-ghost" type="button" id="user-avatar">Войти</button>';
      var b = $('user-avatar');
      if (b) b.addEventListener('click', N.openLoginModal);
    }
    /* в демо-режиме разметку не трогаем: аватар уже есть на странице */
  }

  /* ---------- метка текущего тарифа ---------- */
  function markCurrentPlan() {
    if (!plansGrid) return;
    plansGrid.querySelectorAll('.plan-current-tag').forEach(function (t) { t.remove(); });
    var key = (N && N.state && N.state.me && N.state.me.plan) ? N.state.me.plan : demoPlan();
    var card = plansGrid.querySelector('[data-plan-card="' + key + '"]');
    var head = card && card.querySelector('.plan-head');
    if (!head) return;
    var tag = document.createElement('div');
    tag.className = 'plan-current-tag';
    tag.textContent = 'Ваш текущий тариф';
    head.insertAdjacentElement('afterend', tag);
    plansGrid.querySelectorAll('button[data-plan]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.dataset.plan === key ? 'true' : 'false');
    });
  }

  async function refreshAccount() {
    if (N) { try { await N.loadMe(); } catch (e) { console.warn('Не удалось загрузить аккаунт:', e); } }
    syncAccountLink();
    markCurrentPlan();
  }

  /* ---------- запуск браузера ---------- */
  async function startBrowser(button) {
    if (button && (button.disabled || button.classList.contains('loading'))) return;
    setBusy(button, true);
    say(actionNotice, 'Создаю изолированную сессию Chromium… Первый запуск может занять немного времени.');
    try {
      if (!N) throw new Error('demo');
      var session = await N.api('/api/session', { method: 'POST', body: '{}' });
      var dest = session && (session.url || session.shellUrl);
      if (!dest) throw new Error('Сервер не вернул адрес браузерной сессии.');
      say(actionNotice, 'Сессия готова. Перенаправляю…');
      window.location.assign(dest);
    } catch (err) {
      if (demo) {
        say(actionNotice, 'Бэкенд не подключён — открываю демо-вид браузера.');
        setTimeout(function () { window.location.assign('/browser.html'); }, 700);
        return;
      }
      say(actionNotice, 'Не удалось запустить браузер: ' + err.message, true);
      setBusy(button, false);
    }
  }

  /* ---------- покупка тарифа ---------- */
  async function purchase(button, plan) {
    setBusy(button, true);
    say(planNotice, 'Проверяю доступность тарифа ' + planName(plan) + '…');
    if (demo) {
      setDemoPlan(plan);
      markCurrentPlan();
      say(planNotice, 'Демо-тариф ' + planName(plan) + ' активирован: деньги не списывались, оплата появится позже. Выбор сохранён на этом устройстве.');
      setBusy(button, false);
      return;
    }
    var me = null;
    try { me = await N.loadMe(); } catch (e) {}
    if (!me || !me.user) {
      setBusy(button, false);
      say(planNotice, '');
      N.openLoginModal();
      return;
    }
    try {
      var result = await N.api('/api/billing/purchase', { method: 'POST', body: JSON.stringify({ plan: plan }) });
      await N.loadMe();
      markCurrentPlan();
      say(planNotice, (result && result.demo) ? 'Демо-тариф активирован. Деньги не списывались.' : 'Тариф ' + planName(plan) + ' обновлён.');
    } catch (err) {
      say(planNotice, err.message || 'Платный тариф пока недоступен: платёжная система не подключена.', true);
    } finally {
      setBusy(button, false);
    }
  }

  /* ---------- привязки ---------- */
  document.querySelectorAll('#btn-start-browser, #btn-cta-start').forEach(function (b) {
    b.addEventListener('click', function () { startBrowser(b); });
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

  /* поиск в мокапе тоже запускает реальную (или демо) сессию */
  var mockSearch = document.querySelector('.mockup-search .search-go');
  if (mockSearch) mockSearch.addEventListener('click', function () { startBrowser(mockSearch); });

  window.addEventListener('focus', refreshAccount);
  window.addEventListener('storage', function (e) { if (e.key === DEMO_PLAN_KEY) markCurrentPlan(); });

  await refreshAccount();
});
})();
