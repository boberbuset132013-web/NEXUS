(function () {
  'use strict';

  if (window.__NEXUS_APP__) return;
  window.__NEXUS_APP__ = true;

  function ready(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
    } else {
      fn();
    }
  }

  ready(async function () {
    var $ = function (id) { return document.getElementById(id); };
    var heroActions = document.querySelector('.hero-actions');
    var plansGrid = $('plans-grid');

    function makeNotice(id) {
      var el = document.createElement('div');
      el.className = 'notice hidden';
      el.id = id;
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      return el;
    }

    var actionNotice = null, planNotice = null;
    if (heroActions) {
      actionNotice = makeNotice('nexus-action-status');
      heroActions.insertAdjacentElement('afterend', actionNotice);
    }
    if (plansGrid) {
      planNotice = makeNotice('nexus-plan-status');
      plansGrid.insertAdjacentElement('afterend', planNotice);
    }

    function say(el, text, isWarn) {
      if (!el) return;
      if (!text) {
        el.textContent = '';
        el.classList.add('hidden');
        el.classList.remove('notice-warn');
        return;
      }
      el.textContent = text;
      el.classList.toggle('notice-warn', !!isWarn);
      el.classList.remove('hidden');
    }

    function setBusy(btn, on) {
      if (!btn) return;
      btn.classList.toggle('loading', !!on);
      btn.disabled = !!on;
      btn.setAttribute('aria-busy', on ? 'true' : 'false');
    }

    function labelOf(btn) {
      return btn ? (btn.querySelector('.btn-in') || btn) : null;
    }

    var LS_PLAN = 'nexus-demo-plan';
    var LS_PURCHASES = 'nexus-purchases';
    var LS_ME = 'nx_me';

    function lsGet(k, fb) {
      try {
        var v = localStorage.getItem(k);
        return v === null ? fb : JSON.parse(v);
      } catch (e) { return fb; }
    }

    function lsSet(k, v) {
      try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
    }

    function rid(p) {
      return p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    // ИСПРАВЛЕНО: правильные названия тарифов
    var PLAN_NAMES = { 
      free: 'Free', 
      pro: 'Pro', 
      proplus: 'Plus'  // Было "Pro+", теперь "Plus"
    };
    var PLAN_PRICES = { free: 0, pro: 200, proplus: 399 };

    var N = null, LIVE = false;

    try {
      if (!window.NEXUS) {
        await new Promise(function (resolve, reject) {
          var s = document.createElement('script');
          s.src = '/js/common.js';
          s.onload = resolve;
          s.onerror = function () { reject(new Error('Не удалось загрузить common.js')); };
          document.head.appendChild(s);
        });
      }
      N = window.NEXUS || null;
    } catch (e) {
      N = null;
    }

    if (N) {
      try {
        var probe = await fetch('/api/me', { credentials: 'same-origin', cache: 'no-store' });
        LIVE = probe.ok;
      } catch (e) {
        LIVE = false;
      }
    }

    function currentPlan() {
      var me = N && N.state && N.state.me;
      if (LIVE && me && me.plan) return me.plan;
      return lsGet(LS_PLAN, 'free');
    }

    function currentUser() {
      var me = N && N.state && N.state.me;
      return (me && me.user) || null;
    }

    // ВОЗВРАЩЕНА: анимация счётчика цены
    function animateCounter(el, target, duration) {
      if (el.dataset.animated === '1') return;
      el.dataset.animated = '1';
      
      var start = 0;
      var startTime = performance.now();
      duration = duration || 1500;

      function update(currentTime) {
        var elapsed = currentTime - startTime;
        var progress = Math.min(elapsed / duration, 1);
        
        // Easing функция (ease-out cubic)
        var easeProgress = 1 - Math.pow(1 - progress, 3);
        
        var current = Math.floor(start + (target - start) * easeProgress);
        el.textContent = current;
        
        if (progress < 1) {
          requestAnimationFrame(update);
        } else {
          el.textContent = target;
        }
      }
      
      requestAnimationFrame(update);
    }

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
        var k = b.dataset.plan;
        var isCurrent = k === key;
        b.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
        var l = labelOf(b);
        if (!l) return;
        if (isCurrent) l.textContent = 'Текущий тариф';
        else if (k === 'free') l.textContent = 'Начать бесплатно';
        else l.textContent = 'Выбрать ' + PLAN_NAMES[k];
      });
    }

    // ИСПРАВЛЕНО: теперь правильно вызывает animateCounter
    async function applyServerPlans() {
      if (!LIVE || !plansGrid) return;
      try {
        var r = await fetch('/api/plans', { credentials: 'same-origin', cache: 'no-store' });
        if (!r.ok) return;
        var data = await r.json();
        var list = (data && data.plans) || [];

        list.forEach(function (p) {
          var card = plansGrid.querySelector('[data-plan-card="' + p.key + '"]');
          if (!card) return;
          if (PLAN_NAMES[p.key] !== p.name && p.name) PLAN_NAMES[p.key] = p.name;
          if (typeof p.priceRub === 'number') {
            PLAN_PRICES[p.key] = p.priceRub;
            var amount = card.querySelector('.plan-price .amount');
            if (amount) {
              amount.dataset.count = String(p.priceRub);
              amount.dataset.done = '1';
              amount.textContent = '0'; // Начальное значение для анимации
              
              // Запустить анимацию через IntersectionObserver
              if ('IntersectionObserver' in window) {
                var observer = new IntersectionObserver(function (entries) {
                  entries.forEach(function (entry) {
                    if (entry.isIntersecting) {
                      animateCounter(entry.target, p.priceRub, 1500);
                      observer.unobserve(entry.target);
                    }
                  });
                }, { threshold: 0.5 });
                observer.observe(amount);
              } else {
                // Fallback: анимировать сразу
                setTimeout(function () {
                  animateCounter(amount, p.priceRub, 1500);
                }, 300);
              }
            }
          }
          var btn = card.querySelector('button[data-plan]');
          if (!btn) return;
          btn.disabled = false;
          btn.title = '';
        });
        markCurrentPlan();
      } catch (e) {
        console.error('[applyServerPlans]', e);
      }
    }

    function syncAccountLink() {
      var slot = $('nav-right');
      if (!slot) return;
      var user = currentUser();

      if (user) {
        var label = String(user.name || user.email || 'Аккаунт').replace(/[<>&"]/g, '');
        var initial = (label.trim()[0] || 'U').toUpperCase();
        slot.innerHTML = '<a class="avatar" href="/account.html" id="user-avatar" aria-label="Личный кабинет" title="' + label + '">' +
          (user.picture ? '<img src="' + String(user.picture).replace(/"/g, '') + '" alt="">' : '<span>' + initial + '</span>') + '</a>';
        return;
      }

      if (LIVE && N && N.openLoginModal) {
        slot.innerHTML = '<button class="btn btn-ghost" type="button" id="user-avatar"><span class="btn-in">Войти</span></button>';
        var b = $('user-avatar');
        if (b) b.addEventListener('click', N.openLoginModal);
        return;
      }

      var av = $('user-avatar');
      if (!av) {
        slot.innerHTML = '<a class="avatar" href="/account.html" id="user-avatar" aria-label="Личный кабинет" title="Гость"><span>N</span></a>';
      } else if (av.tagName !== 'A') {
        av.style.cursor = 'pointer';
        av.addEventListener('click', function () { location.assign('/account.html'); });
      }
    }

    async function refreshAccount() {
      if (LIVE && N && N.loadMe) {
        try { await N.loadMe(true); } catch (e) {}
      }
      syncAccountLink();
      markCurrentPlan();
    }

    async function startBrowser(button) {
      if (button && (button.disabled || button.classList.contains('loading'))) return;

      if (!LIVE) {
        setBusy(button, true);
        say(actionNotice, 'Сервер сессий ещё не развёрнут — открываю интерфейс браузера.', true);
        setTimeout(function () { location.assign('/browser.html'); }, 800);
        return;
      }

      setBusy(button, true);
      say(actionNotice, 'Создаю изолированную сессию Chromium… Первый запуск может занять до двух минут.');

      try {
        var session = await N.api('/api/session', { method: 'POST', body: '{}' });
        var dest = session && (session.shellUrl || session.url);
        if (!dest) throw new Error('Сервер не вернул адрес браузерной сессии.');
        var how = session.provider === 'local' ? 'свой Chromium' : session.provider;
        var mode = session.mode === 'live' ? 'live-поток' : 'screenshot-режим';
        say(actionNotice, 'Сессия готова (' + how + ', ' + mode + '). Перенаправляю…');
        setTimeout(function () { location.assign(dest); }, 600);
      } catch (err) {
        var msg = err && err.message ? err.message : 'неизвестная ошибка';
        if (/429|лимит/i.test(msg)) {
          say(actionNotice, msg + ' Завершите активную сессию в кабинете или повысьте тариф.', true);
        } else if (/503|узел|node/i.test(msg)) {
          say(actionNotice, 'Браузерный узел недоступен: ' + msg + ' Открываю интерфейс с диагностикой.', true);
          setTimeout(function () { location.assign('/browser.html'); }, 1400);
        } else {
          say(actionNotice, 'Не удалось запустить браузер: ' + msg, true);
        }
        setBusy(button, false);
      }
    }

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
        if (N.openLoginModal) N.openLoginModal();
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

    ['btn-start-browser', 'btn-cta-start'].forEach(function (id) {
      var b = $(id);
      if (b) b.addEventListener('click', function () { startBrowser(b); });
    });

    if (plansGrid) {
      plansGrid.addEventListener('click', function (ev) {
        var b = ev.target.closest('button[data-plan]');
        if (!b || b.dataset.soon === '1') return;
        var plan = b.dataset.plan;
        if (plan === 'free') { startBrowser(b); return; }
        purchase(b, plan);
      });
    }

    var mockSearch = document.querySelector('.mockup-search .search-go');
    if (mockSearch) mockSearch.addEventListener('click', function () { startBrowser(mockSearch); });

    window.addEventListener('focus', refreshAccount);
    window.addEventListener('storage', function (e) {
      if (e.key === LS_PLAN || e.key === LS_ME) refreshAccount();
    });
    if (N && N.on) N.on(function () { refreshAccount(); });

    await refreshAccount();
    await applyServerPlans();

    if (!LIVE) {
      try {
        if (!sessionStorage.getItem('nexus-mode-hint')) {
          sessionStorage.setItem('nexus-mode-hint', '1');
          setTimeout(function () {
            say(actionNotice, 'Сайт работает в демо-режиме: интерфейс полностью живой, сервер сессий пока не развёрнут.');
          }, 1500);
        }
      } catch (e) {}
    }
  });
})();