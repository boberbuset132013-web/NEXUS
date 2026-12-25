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
      window.location.href = s.url || s.shellUrl;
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
    if (!grid || !Array.isArray(plans)) return;

    const meta = {
      free: { name: 'Free', icon: '◉', a: '56,189,248', b: '79,124,255' },
      pro: { name: 'Pro', icon: 'ϟ', a: '79,124,255', b: '139,92,246' },
      proplus: { name: 'Pro+', icon: '◇', a: '139,92,246', b: '56,189,248' }
    };

    grid.innerHTML = plans.map((p, index) => {
      const m = meta[p.key];
      if (!m) return '';
      const price = Number(p.priceRub) || 0;
      const current = me && me.plan === p.key
        ? '<div class="plan-current-tag">Ваш текущий тариф</div>' : '';
      const action = p.key === 'free'
        ? '<button class="btn btn-ghost" data-plan="free">Начать бесплатно</button>'
        : '<button class="btn btn-primary" type="button" disabled>Скоро</button>';
      const features = (Array.isArray(p.features) ? p.features : [])
        .map((f, i) => '<li style="--i:' + i + '">' + window.NEXUS.esc(f) + '</li>')
        .join('');

      return `
        <article class="card plan reveal in ${p.key === 'pro' ? 'plan-popular' : ''}"
          style="--d:${index * 110}ms; --pa:${m.a}; --pb:${m.b}">
          <div class="plan-head"><h3>${m.name}</h3><span class="plan-ic">${m.icon}</span></div>
          ${current}
          <div class="plan-price"><span class="amount">${price}</span>&nbsp;₽ <small>${price === 0 ? 'навсегда' : '/ мес'}</small></div>
          <ul>${features}</ul>
          ${action}
        </article>`;
    }).join('');

  }

  const plansGrid = document.getElementById('plans-grid');
  if (plansGrid) {
    plansGrid.addEventListener('click', (event) => {
      const button = event.target.closest('[data-plan="free"]');
      if (!button) return;
      const launch = document.getElementById('open-browser');
      if (launch) launch.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  window.NEXUS.loadMe().then((me) => window.NEXUS.api('/api/plans')).then((d) => {
    renderPlans(d.plans, window.NEXUS.state.me);
  }).catch((e) => console.error('Не удалось загрузить тарифы:', e));
})();
