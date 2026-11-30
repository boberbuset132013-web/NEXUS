/* NEXUS — лендинг: запуск сессии и блок тарифов. */
(function () {
  'use strict';

  // --- Запуск сессии ---
  async function openBrowser(btn) {
    const status = document.getElementById('launch-status');
    btn.disabled = true;
    status.textContent = 'Создаю изолированную сессию Chromium… (первый запуск до 1–2 минут)';
    try {
      const s = await window.NEXUS.api('/api/session', { method: 'POST', body: '{}' });
      status.textContent = 'Сессия готова. Перенаправляю…';
      window.location.href = s.shellUrl;
    } catch (e) {
      status.textContent = 'Ошибка: ' + e.message;
      btn.disabled = false;
    }
  }
  document.querySelectorAll('#open-browser, #open-browser-2').forEach((b) => {
    b.addEventListener('click', () => openBrowser(b));
  });

  // --- Тарифы ---
  function renderPlans(plans, me) {
    const grid = document.getElementById('plans-grid');
    if (!grid) return;
    const planNames = { free: 'Free', pro: 'Pro', proplus: 'Pro+' };
    grid.innerHTML = plans.map((p) => {
      const popular = p.key === 'pro' ? '<div class="plan-tag">Популярный</div>' : '';
      const current = me && me.plan === p.key
        ? '<div class="plan-current-tag">Ваш текущий тариф</div>' : '';
      const action = p.key === 'free'
        ? '<button class="btn" data-plan="free">Начать бесплатно</button>'
        : (me && me.billingDemo
          ? '<button class="btn btn-primary" data-plan="' + p.key + '">Демо: ' + planNames[p.key] + '</button>'
          : '<button class="btn btn-primary" type="button" disabled title="Платёжная система ещё не подключена">Скоро</button>');
      return `
        <div class="card plan ${p.key === 'pro' ? 'plan-popular' : ''}">
          ${popular}
          <h3>${planNames[p.key]}</h3>
          ${current}
          <div class="plan-price">${p.priceRub === 0 ? '0 ₽' : p.priceRub + ' ₽'}<small>${p.priceRub === 0 ? ' навсегда' : ' / мес'}</small></div>
          <ul>${p.features.map((f) => '<li>' + window.NEXUS.esc(f) + '</li>').join('')}</ul>
          ${action}
        </div>`;
    }).join('');

    grid.querySelectorAll('[data-plan]').forEach((b) => {
      b.addEventListener('click', () => {
        if (b.dataset.plan === 'free') {
          const btn = document.getElementById('open-browser');
          if (btn) btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        // Покупка: гостю сначала нужно войти, чтобы покупка сохранилась за аккаунтом
        const meNow = window.NEXUS.state.me;
        if (!meNow || !meNow.user) {
          window.NEXUS.openLoginModal();
          return;
        }
        window.location.href = '/account.html?buy=' + b.dataset.plan;
      });
    });
  }

  window.NEXUS.loadMe().then((me) => window.NEXUS.api('/api/plans')).then((d) => {
    renderPlans(d.plans, window.NEXUS.state.me);
  }).catch((e) => console.error('Не удалось загрузить тарифы:', e));
})();
