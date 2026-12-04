/* NEXUS — remote headless Chromium screen + input bridge */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const sid = params.get('sid');
  const token = params.get('token');
  if (sid && token) history.replaceState(null, '', '/browser.html?sid=' + encodeURIComponent(sid));
  const canvas = $('browser-screen');
  const ctx = canvas.getContext('2d', { alpha: false });
  const placeholder = $('vnc-placeholder');
  let stopped = false;
  let busy = false;
  let lastUrl = '';
  let timer = null;

  if (!sid || !/^[a-f0-9]{12}$/.test(sid) || !token || !/^[a-f0-9]{48}$/.test(token)) {
    placeholder.textContent = 'Ссылка на сессию некорректна. Вернитесь на главную и запустите браузер заново.';
    return;
  }

  const api = (action = '', method = 'GET', body) => fetch(
    '/api/session/' + encodeURIComponent(sid) + (action ? '/' + action : ''),
    { method, headers: { 'x-nexus-session-token': token, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }
  ).then(async (r) => {
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Ошибка браузерного узла: ' + r.status);
    return data;
  });

  function status(message) { $('shell-status').textContent = message; }
  function showError(error) {
    placeholder.style.display = 'block';
    placeholder.textContent = error.message || 'Браузер временно недоступен.';
    status('Ошибка соединения');
  }
  async function sendInput(payload) {
    try { await api('input', 'POST', payload); }
    catch (e) { if (!stopped) status(e.message); }
  }

  async function refresh() {
    if (stopped || busy) return;
    busy = true;
    try {
      const st = await api();
      const plan = st.plan || 'free';
      $('shell-plan').textContent = plan === 'proplus' ? 'Pro+' : plan === 'pro' ? 'Pro' : 'Free';
      $('shell-plan').className = 'pill ' + (plan === 'proplus' ? 'pill-proplus' : plan === 'pro' ? 'pill-pro' : 'pill-free');
      const seconds = Math.max(0, Number(st.expiresInSec) || 0);
      $('shell-timer').textContent = 'Осталось: ' + Math.floor(seconds / 60) + ' мин ' + String(seconds % 60).padStart(2, '0') + ' сек';
      if (seconds <= 0) throw new Error('Время сессии закончилось. Запустите новый браузер.');
      if (st.url && st.url !== lastUrl) {
        lastUrl = st.url;
        $('address').value = st.url === 'about:blank' ? '' : st.url;
      }
      const shot = await api('screenshot');
      const img = new Image();
      img.onload = () => {
        canvas.width = img.naturalWidth || 1280;
        canvas.height = img.naturalHeight || 800;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.style.display = 'block';
        placeholder.style.display = 'none';
      };
      img.src = 'data:image/jpeg;base64,' + shot.image;
      status('Chromium активен · нажмите на страницу для управления');
    } catch (e) {
      showError(e);
      if (e.message.includes('Сессия') || e.message.includes('закончилось')) stopped = true;
    } finally {
      busy = false;
    }
  }

  async function navigate(value) {
    let target = String(value || '').trim();
    if (!target) return;
    if (!/^https?:\/\//i.test(target)) target = 'https://' + target;
    try {
      status('Открываю ' + target + '…');
      await api('navigate', 'POST', { url: target });
      lastUrl = target;
      await refresh();
    } catch (e) { showError(e); }
  }

  $("#text-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const field = $("#text-entry");
    if (!field.value) return;
    await sendInput({ action: "type", text: field.value });
    field.value = "";
    $("#browser-screen").focus();
  });

  $('address-form').addEventListener('submit', (e) => {
    e.preventDefault();
    navigate($('address').value);
  });
  $('nav-reload').addEventListener('click', () => navigate(lastUrl || $('address').value));
  $('nav-back').addEventListener('click', () => sendInput({ action: 'press', key: 'Alt+ArrowLeft' }));
  $('nav-forward').addEventListener('click', () => sendInput({ action: 'press', key: 'Alt+ArrowRight' }));

  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
  }
  canvas.addEventListener('pointerdown', (e) => {
    canvas.focus();
    const p = point(e);
    sendInput({ action: 'click', x: p.x, y: p.y, button: e.button === 2 ? 'right' : 'left' });
    e.preventDefault();
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    sendInput({ action: 'wheel', delta_x: e.deltaX, delta_y: e.deltaY });
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key.toLowerCase() === 'l') { e.preventDefault(); $('address').focus(); $('address').select(); return; }
    if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) sendInput({ action: 'type', text: e.key });
    else {
      const map = { ' ': 'Space', 'ArrowUp': 'ArrowUp', 'ArrowDown': 'ArrowDown', 'ArrowLeft': 'ArrowLeft', 'ArrowRight': 'ArrowRight', 'Enter': 'Enter', 'Backspace': 'Backspace', 'Tab': 'Tab', 'Escape': 'Escape', 'Delete': 'Delete' };
      if (map[e.key]) sendInput({ action: 'press', key: map[e.key] });
    }
    e.preventDefault();
  });

  $('btn-fullscreen').addEventListener('click', () => {
    const el = $('vnc-wrap');
    if (document.fullscreenElement) document.exitFullscreen();
    else if (el.requestFullscreen) el.requestFullscreen();
  });
  $('btn-end').addEventListener('click', async () => {
    if (!confirm('Завершить сессию браузера?')) return;
    $('btn-end').disabled = true;
    try { await api('', 'DELETE'); stopped = true; location.href = '/'; }
    catch (e) { alert('Не удалось завершить сессию: ' + e.message); $('btn-end').disabled = false; }
  });

  window.NEXUS.loadMe().catch(() => {});
  refresh();
  timer = setInterval(refresh, 1200);
  window.addEventListener('beforeunload', () => { stopped = true; if (timer) clearInterval(timer); });
})();