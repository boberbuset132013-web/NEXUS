/* NEXUS landing page wiring. Keeps the visual design separate from app behavior. */
(function () {
  'use strict';

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = function () { reject(new Error('Не удалось загрузить ' + src)); };
      document.head.appendChild(script);
    });
  }

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true });
    else fn();
  }

  ready(async function () {
    var status = document.createElement('p');
    status.className = 'status small muted';
    status.id = 'nexus-action-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    var heroActions = document.querySelector('.hero-actions');
    if (heroActions) heroActions.insertAdjacentElement('afterend', status);

    var plans = document.getElementById('plans-grid');
    if (plans) {
      var planStatus = document.createElement('p');
      planStatus.className = 'status small muted';
      planStatus.id = 'nexus-plan-status';
      planStatus.setAttribute('role', 'status');
      planStatus.setAttribute('aria-live', 'polite');
      plans.insertAdjacentElement('afterend', planStatus);
    }

    try {
      if (!window.NEXUS) await loadScript('/js/common.js');
    } catch (error) {
      status.textContent = error.message;
      console.error(error);
      return;
    }

    var N = window.NEXUS;
    var $ = function (id) { return document.getElementById(id); };

    function say(message, isError, target) {
      var el = target || status;
      if (!el) return;
      el.textContent = message || '';
      el.style.color = isError ? '#fbbf24' : '';
    }

    function syncAccountLink() {
      var slot = $('nav-right');
      if (!slot) return;
      var me = N.state && N.state.me;
      if (me && me.user) {
        var label = (me.user.name || me.user.email || 'Аккаунт').replace(/[<>&"]/g, '');
        slot.innerHTML = '<a class="avatar" href="/account.html" id="user-avatar" aria-label="Личный кабинет" title="' +
          label + '"><span>' + (label.trim()[0] || 'U').toUpperCase() + '</span></a>';
      } else {
        slot.innerHTML = '<button class="btn btn-ghost" type="button" id="user-avatar">Войти</button>';
        $('user-avatar').addEventListener('click', N.openLoginModal);
      }
    }

    async function refreshAccount() {
      try { await N.loadMe(); } catch (error) { console.warn('Не удалось загрузить аккаунт:', error); }
      syncAccountLink();
      markCurrentPlan();
    }

    async function startBrowser(button) {
      if (button && button.disabled) return;
      var oldText = button ? button.innerHTML : '';
      if (button) button.disabled = true;
      say('Создаю изолированную сессию Chromium… Первый запуск может занять немного времени.');
      try {
        var session = await N.api('/api/session', { method: 'POST', body: '{}' });
        var destination = session && (session.url || session.shellUrl);
        if (!destination) throw new Error('Сервер не вернул адрес браузерной сессии.');
        say('Сессия готова. Перенаправляю…');
        window.location.assign(destination);
      } catch (error) {
        say('Не удалось запустить браузер: ' + error.message, true);
        if (button) {
          button.disabled = false;
          button.innerHTML = oldText;
        }
      }
    }

    function markCurrentPlan() {
      if (!plans) return;
      plans.querySelectorAll('.plan-current-tag').forEach(function (tag) { tag.remove(); });
      var me = N.state && N.state.me;
      var key = me && me.plan ? me.plan : 'free';
      var card = plans.querySelector('[data-plan-card="' + key + '"]');
      var head = card && card.querySelector('.plan-head');
      if (!head) return;
      var tag = document.createElement('div');
      tag.className = 'plan-current-tag';
      tag.textContent = 'Ваш текущий тариф';
      head.insertAdjacentElement('afterend', tag);
    }

    document.querySelectorAll('#btn-start-browser, #btn-cta-start').forEach(function (button) {
      button.addEventListener('click', function () { startBrowser(button); });
    });

    if (plans) {
      plans.addEventListener('click', async function (event) {
        var button = event.target.closest('button[data-plan]');
        if (!button) return;
        var plan = button.dataset.plan;
        if (plan === 'free') {
          startBrowser(button);
          return;
        }

        var me = N.state && N.state.me;
        if (!me) {
          try { me = await N.loadMe(); } catch (_) {}
        }
        if (!me || !me.user) {
          N.openLoginModal();
          return;
        }

        var original = button.innerHTML;
        button.disabled = true;
        button.textContent = 'Проверяем…';
        say('Проверяю доступность тарифа…', false, $('nexus-plan-status'));
        try {
          var result = await N.api('/api/billing/purchase', {
            method: 'POST',
            body: JSON.stringify({ plan: plan })
          });
          await N.loadMe();
          markCurrentPlan();
          say(result && result.demo
            ? 'Демо-тариф активирован. Деньги не списывались.'
            : 'Тариф обновлён.', false, $('nexus-plan-status'));
        } catch (error) {
          say(error.message || 'Платный тариф пока недоступен.', true, $('nexus-plan-status'));
        } finally {
          button.disabled = false;
          button.innerHTML = original;
        }
      });
    }

    // Search action in the browser mockup launches the real remote browser.
    var mockSearch = document.querySelector('.mockup-search .search-go');
    if (mockSearch) mockSearch.addEventListener('click', function () { startBrowser(mockSearch); });

    // Keep the avatar/account control in sync after OAuth and on initial load.
    await refreshAccount();
    window.addEventListener('focus', refreshAccount);
  });
})();
