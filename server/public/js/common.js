/* NEXUS — общая логика фронтенда: /api/me, шапка, вход (Google/GitHub),
   рекламный баннер для Free/гостя. Без фреймворков, нативный JS. */
(function () {
  'use strict';

  const state = { me: null };

  async function api(path, opts) {
    const res = await fetch(path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, opts));
    let data = null;
    try { data = await res.json(); } catch { /* не-JSON ответ */ }
    if (!res.ok) {
      const err = new Error((data && data.error) || ('HTTP ' + res.status));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function loadMe() {
    state.me = await api('/api/me');
    return state.me;
  }

  function avatarHtml(user) {
    if (!user) return '';
    if (user.avatar) return '<span class="avatar"><img src="' + esc(user.avatar) + '" alt=""></span>';
    const initial = esc((user.name || 'U').trim()[0].toUpperCase());
    return '<span class="avatar">' + initial + '</span>';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  // Шапка: либо «Войти», либо аватар. Работает после OAuth-редиректа на любую страницу.
  function renderNavAuth() {
    const el = document.getElementById('nav-auth');
    if (!el) return;
    const me = state.me;
    if (me && me.user) {
      el.innerHTML = '<a href="/account.html" title="Личный кабинет">' + avatarHtml(me.user) + '</a>';
    } else {
      el.innerHTML = '<button class="btn" id="login-open">Войти</button>';
      document.getElementById('login-open').addEventListener('click', openLoginModal);
    }
  }

  // Модальное окно входа: Google и GitHub, с сохранением страницы возврата.
  function openLoginModal() {
    const back = encodeURIComponent(location.pathname + location.search);
    const wrap = document.createElement('div');
    wrap.id = 'login-modal';
    wrap.style.cssText = 'position:fixed;inset:0;background:rgba(5,7,11,.7);backdrop-filter:blur(6px);' +
      'display:flex;align-items:center;justify-content:center;z-index:100;padding:20px;';
    wrap.innerHTML = `
      <div class="card" style="max-width:400px;width:100%;text-align:center;position:relative">
        <button id="login-close" class="btn btn-ghost" style="position:absolute;top:12px;right:12px;padding:6px 10px">&times;</button>
        <h3 style="margin-bottom:6px">Вход в NEXUS</h3>
        <p class="muted small" style="margin-bottom:22px">Гость и Free имеют одинаковые возможности.
        Вход нужен, чтобы сохранить покупки и подписку за аккаунтом.</p>
        <div style="display:grid;gap:10px">
          <a class="btn" id="login-google" href="#">
            <svg viewBox="0 0 24 24"><path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.1h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.2-2.1 3.7-5.1 3.7-8.6z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.2 1.2-3.2 0-6-2.2-7-5.1l-3.9 3C3.1 21.3 7.2 24 12 24z"/><path fill="#FBBC05" d="M5 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3l-3.9-3C.5 8.3 0 10.1 0 12s.5 3.7 1.4 5.3l3.6-3z"/><path fill="#EA4335" d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.3-3.2C17 1.1 14.2 0 12 0 7.2 0 3.1 2.7 1.4 6.7l3.9 3c1-2.9 3.8-5 6.7-5z"/></svg>
            Войти через Google</a>
          <a class="btn" id="login-github" href="#">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55v-2.17c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.72.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.7 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.19-1.49 3.15-1.18 3.15-1.18.62 1.59.23 2.76.11 3.05.73.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 5.66.41.35.77 1.05.77 2.12v3.15c0 .3.21.66.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"/></svg>
            Войти через GitHub</a>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const enabled = state.me && state.me.oauth ? state.me.oauth : { google: true, github: true };
    const g = document.getElementById('login-google');
    const gh = document.getElementById('login-github');
    if (enabled.google) g.href = '/auth/google?redirect=' + back;
    else { g.classList.add('hidden'); }
    if (enabled.github) gh.href = '/auth/github?redirect=' + back;
    else { gh.classList.add('hidden'); }
    document.getElementById('login-close').addEventListener('click', () => wrap.remove());
    wrap.addEventListener('click', (e) => { if (e.target === wrap) wrap.remove(); });
  }

  // House ads: собственные заглушки, место под будущую рекламную сеть.
  const ADS = [
    { title: 'NEXUS Pro — без рекламы, сессии до 6 часов', url: '/pricing.html' },
    { title: 'NEXUS Pro+ — максимум: 4 сессии и 12 часов', url: '/pricing.html' },
    { title: 'Удалённый браузер с любого устройства — это NEXUS', url: '/' },
  ];
  function renderAd(slotId) {
    const el = document.getElementById(slotId);
    if (!el) return;
    if (!state.me || !state.me.adsEnabled) { el.classList.add('hidden'); return; }
    const ad = ADS[Math.floor(Math.random() * ADS.length)];
    el.innerHTML = '<span class="ad-label">Реклама</span><span>' + esc(ad.title) + '</span>' +
      '<a class="btn btn-ghost" href="' + esc(ad.url) + '" style="padding:6px 14px">Подробнее</a>';
  }

  async function boot() {
    try { await loadMe(); } catch (e) { console.error('Не удалось загрузить /api/me:', e); }
    renderNavAuth();
    document.querySelectorAll('[data-ad]').forEach((el) => renderAd(el.id));
  }

  window.NEXUS = { api, loadMe, esc, openLoginModal, renderNavAuth, renderAd, state, boot };
  if (document.readyState !== 'loading') boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();
