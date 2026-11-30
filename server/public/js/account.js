/* NEXUS — личный кабинет: профиль, подписка, история покупок, демо-покупка. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  function fmtDate(ts) {
    return ts ? new Date(ts).toLocaleString('ru-RU') : '—';
  }
  function planPillClass(plan) {
    return plan === 'proplus' ? 'pill pill-proplus' : plan === 'pro' ? 'pill pill-pro' : 'pill pill-free';
  }

  function render(me) {
    if (!me.user) {
      $('guest-view').classList.remove('hidden');
      $('account-view').classList.add('hidden');
      $('guest-login').addEventListener('click', () => window.NEXUS.openLoginModal());
      return;
    }
    const u = me.user;
    $('guest-view').classList.add('hidden');
    $('account-view').classList.remove('hidden');

    $('acc-avatar').outerHTML = '<span id="acc-avatar">' +
      (u.avatar ? '<span class="avatar"><img src="' + window.NEXUS.esc(u.avatar) + '" alt=""></span>'
        : '<span class="avatar">' + window.NEXUS.esc((u.name || 'U')[0].toUpperCase()) + '</span>') + '</span>';
    $('acc-name').textContent = u.name || 'Пользователь';
    $('acc-id').textContent = 'ID: ' + u.id;
    $('acc-email').textContent = u.email ? 'Через ' + (u.provider === 'google' ? 'Google' : 'GitHub') + ' · ' + u.email : '';
    const planEl = $('acc-plan');
    planEl.textContent = u.planName;
    planEl.className = planPillClass(u.plan);

    const sub = u.subscription;
    $('sub-plan').innerHTML = '<span class="' + planPillClass(u.plan) + '">' + u.planName + '</span>';
    $('sub-status').innerHTML = sub && sub.status === 'active'
      ? '<span class="pill pill-active">Активна</span>' : '<span class="pill pill-free">Нет подписки</span>';
    $('sub-started').textContent = fmtDate(sub && sub.started_at);
    $('sub-expires').textContent = sub && sub.expires_at ? fmtDate(sub.expires_at) : 'Бессрочно (демо)';
    $('cancel-sub').classList.toggle('hidden', !(sub && sub.status === 'active'));
    $('demo-note').classList.toggle('hidden', !me.billingDemo);
    $('billing-unavailable').classList.toggle('hidden', Boolean(me.billingDemo));

    loadPurchases();

    // Глубокая ссылка ?buy=pro|proplus
    const want = new URLSearchParams(location.search).get('buy');
    if (want && (want === 'pro' || want === 'proplus')) showBuyPanel(want);
  }

  async function loadPurchases() {
    try {
      const { purchases } = await window.NEXUS.api('/api/billing/purchases');
      const has = purchases.length > 0;
      $('purchases-empty').classList.toggle('hidden', has);
      $('purchases-table').classList.toggle('hidden', !has);
      $('purchases-body').innerHTML = purchases.map((p) => '<tr>' +
        '<td>' + fmtDate(p.created_at) + '</td>' +
        '<td>' + window.NEXUS.esc(p.plan) + '</td>' +
        '<td>' + p.amount_rub + ' ₽</td>' +
        '<td>' + window.NEXUS.esc(p.status) + '</td>' +
        '<td>' + (p.provider === 'demo' ? 'демо' : window.NEXUS.esc(p.provider)) + '</td>' +
        '</tr>').join('');
    } catch (e) {
      $('purchases-empty').textContent = 'Не удалось загрузить историю: ' + e.message;
    }
  }

  function showBuyPanel(plan) {
    $('buy-panel').style.display = 'block';
    $('buy-plan-name').textContent = plan === 'proplus' ? 'Pro+' : 'Pro';
    $('buy-confirm').dataset.plan = plan;
    const canDemo = Boolean(window.NEXUS.state.me && window.NEXUS.state.me.billingDemo);
    $('buy-confirm').disabled = !canDemo;
    $('buy-confirm').textContent = canDemo ? 'Активировать демо-подписку' : 'Оплата недоступна';
    $('buy-description').textContent = canDemo
      ? 'Локальный демо-режим: подписка активируется без списания средств. Это не настоящая покупка.'
      : 'Платёжная система ещё не подключена. Оформить платную подписку сейчас нельзя.';
    $('buy-status').textContent = canDemo ? '' : 'Дождитесь подключения настоящей оплаты.';
    $('buy-panel').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  $('buy-confirm').addEventListener('click', async function () {
    const plan = this.dataset.plan;
    const st = $('buy-status');
    this.disabled = true;
    st.textContent = 'Оформляю…';
    try {
      await window.NEXUS.api('/api/billing/purchase', { method: 'POST', body: JSON.stringify({ plan }) });
      st.textContent = 'Демо-подписка активирована без списания. Это не настоящая покупка.';
      await window.NEXUS.loadMe();
      render(window.NEXUS.state.me);
      loadPurchases();
    } catch (e) {
      st.textContent = 'Ошибка: ' + e.message;
    } finally {
      this.disabled = false;
    }
  });
  $('buy-cancel').addEventListener('click', () => { $('buy-panel').style.display = 'none'; });

  $('cancel-sub').addEventListener('click', async function () {
    if (!confirm('Отменить подписку? (демо-режим, списаний не было)')) return;
    try {
      await window.NEXUS.api('/api/billing/cancel', { method: 'POST', body: '{}' });
      await window.NEXUS.loadMe();
      render(window.NEXUS.state.me);
    } catch (e) { alert('Ошибка: ' + e.message); }
  });

  $('logout').addEventListener('click', async () => {
    await window.NEXUS.api('/auth/logout', { method: 'POST', body: '{}' }).catch(() => {});
    location.href = '/';
  });

  $('open-browser').addEventListener('click', async function () {
    const st = $('launch-status');
    this.disabled = true;
    st.textContent = 'Создаю сессию…';
    try {
      const s = await window.NEXUS.api('/api/session', { method: 'POST', body: '{}' });
      window.location.href = s.url || s.shellUrl;
    } catch (e) {
      st.textContent = 'Ошибка: ' + e.message;
      this.disabled = false;
    }
  });

  window.NEXUS.loadMe().then(render).catch((e) => {
    $('purchases-empty').textContent = 'Ошибка загрузки: ' + e.message;
  });
})();
