/* NEXUS — лендинг: запуск браузера и выбор тарифов. */
(function () {
  'use strict';

  async function openBrowser(btn) {
    const status = document.getElementById('launch-status');
    if (btn) btn.disabled = true;
    if (status) status.textContent = 'Создаю изолированную сессию Chromium… (первый запуск может занять 1–2 минуты)';
    try {
      const session = await window.NEXUS.api('/api/session', { method: 'POST', body: '{}' });
      if (status) status.textContent = 'Сессия готова. Перенаправляю…';
      window.location.href = session.url || session.shellUrl;
    } catch (error) {
      if (status) status.textContent = 'Не удалось запустить браузер: ' + error.message;
      if (btn) btn.disabled = false;
    }
  }

  document.querySelectorAll('#open-browser, #open-browser-2').forEach((button) => {
    button.addEventListener('click', () => openBrowser(button));
  });

  // Не пересобираем карточки через API: сохраняем исходные иконки, эффекты и разметку Qwen.
  const grid = document.getElementById('plans-grid');
  const planStatus = document.getElementById('plan-status');

  function setPlanStatus(message, isError) {
    if (!planStatus) return;
    planStatus.textContent = message || '';
    planStatus.style.color = isError ? '#fbbf24' : '';
  }

  function markCurrentPlan(me) {
    if (!grid) return;
    grid.querySelectorAll('.plan-current-tag').forEach((tag) => tag.remove());
    const key = me && me.plan ? me.plan : 'free';
    const card = grid.querySelector('[data-plan-card="' + key + '"]');
    if (!card) return;
    const tag = document.createElement('div');
    tag.className = 'plan-current-tag';
    tag.textContent = 'Ваш текущий тариф';
    const head = card.querySelector('.plan-head');
    if (head) head.insertAdjacentElement('afterend', tag);
  }

  if (grid) {
    grid.addEventListener('click', async (event) => {
      const button = event.target.closest('button[data-plan]');
      if (!button) return;
      const plan = button.dataset.plan;

      if (plan === 'free') {
        const launch = document.getElementById('open-browser');
        if (launch) launch.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      let me = window.NEXUS.state.me;
      if (!me) {
        try { me = await window.NEXUS.loadMe(); } catch (_) {}
      }
      if (!me || !me.user) {
        window.NEXUS.openLoginModal();
        return;
      }

      const originalText = button.textContent;
      button.disabled = true;
      button.textContent = 'Проверяем…';
      setPlanStatus('Проверяем возможность подключения тарифа…', false);
      try {
        const result = await window.NEXUS.api('/api/billing/purchase', {
          method: 'POST',
          body: JSON.stringify({ plan }),
        });
        await window.NEXUS.loadMe();
        markCurrentPlan(window.NEXUS.state.me);
        setPlanStatus(result && result.demo
          ? 'Демо-тариф активирован без списания денег.'
          : 'Тариф обновлён.', false);
      } catch (error) {
        setPlanStatus(error.message || 'Не удалось подключить тариф.', true);
      } finally {
        button.disabled = false;
        button.textContent = originalText;
      }
    });
  }

  window.NEXUS.loadMe()
    .then(markCurrentPlan)
    .catch((error) => console.error('Не удалось определить текущий тариф:', error));
})();
