/* NEXUS — оболочка сессии: панель сайта + клиент KasmVNC на всё оставшееся
   пространство. Браузер реально работает на сервере в контейнере; iframe здесь —
   лишь контейнер для потока KasmVNC (это не «сайт в iframe»). */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const sid = params.get('sid');
  if (!sid) {
    $('shell-status').textContent = 'Не указан идентификатор сессии. Создайте сессию с главной страницы.';
    return;
  }

  // Доступ к VNC подтверждается HttpOnly-cookie, установленной при создании сессии.
  const frame = document.createElement('iframe');
  frame.src = '/s/' + encodeURIComponent(sid) + '/vnc.html' +
    '?autoconnect=true&resize=scale&path=/s/' + encodeURIComponent(sid) + '/websockify';
  frame.allowFullscreen = true;
  $('vnc-wrap').appendChild(frame);
  frame.addEventListener('load', () => $('vnc-placeholder').remove());
  $('shell-status').textContent = 'Соединение устанавливается…';

  // План и таймер
  async function refreshStatus() {
    try {
      const st = await window.NEXUS.api('/api/session/' + encodeURIComponent(sid));
      const me = window.NEXUS.state.me;
      const planEl = $('shell-plan');
      planEl.textContent = st.plan === 'proplus' ? 'Pro+' : st.plan === 'pro' ? 'Pro' : 'Free';
      planEl.className = 'pill ' + (st.plan === 'proplus' ? 'pill-proplus' : st.plan === 'pro' ? 'pill-pro' : 'pill-free');
      const s = Math.max(0, st.expiresInSec);
      $('shell-timer').textContent = 'Осталось: ' +
        Math.floor(s / 60) + ' мин ' + ('0' + (s % 60)).slice(-2) + ' сек';
      if (s === 0) {
        $('shell-status').textContent = 'Сессия завершена по лимиту времени.';
      } else if (me && me.adsEnabled) {
        $('shell-status').textContent = 'Реклама: Free-тариф. Тарифы — на странице «Тарифы».';
      } else {
        $('shell-status').textContent = 'Сессия активна.';
      }
    } catch (e) {
      if (e.status === 404) {
        $('shell-status').textContent = 'Сессия завершена или не существует.';
        $('shell-timer').textContent = '';
      }
    }
  }
  refreshStatus();
  setInterval(refreshStatus, 15000);

  // Кнопки
  $('btn-fullscreen').addEventListener('click', () => {
    const el = $('vnc-wrap');
    if (document.fullscreenElement) document.exitFullscreen();
    else if (el.requestFullscreen) el.requestFullscreen();
    else if (el.webkitEnterFullscreen) el.webkitEnterFullscreen(); // iPhone Safari
  });

  $('btn-end').addEventListener('click', async () => {
    if (!confirm('Завершить сессию браузера?')) return;
    $('btn-end').disabled = true;
    try {
      await window.NEXUS.api('/api/session/' + encodeURIComponent(sid), { method: 'DELETE' });
      location.href = '/';
    } catch (e) {
      alert('Не удалось завершить сессию: ' + e.message);
      $('btn-end').disabled = false;
    }
  });

  // Рекламный баннер (house ads) — рендерится common.js по data-ad
  window.NEXUS.loadMe().catch(() => {});
})();
