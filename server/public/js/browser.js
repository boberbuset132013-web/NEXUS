(function () {
  'use strict';
  if (window.__NX_BROWSER__) return;
  window.__NX_BROWSER__ = true;

  /* ================= КОНСТАНТЫ ================= */
  var THEMES = {
    midnight: { bg: '#070b11', surface: '#0e1621', line: '#1e2b3a', text: '#e4edf7', dim: '#8fa0b3', accent: '#4f7cff', accent2: '#a855f7' },
    aurora:   { bg: '#04100f', surface: '#0a1c1b', line: '#17322f', text: '#dff5ef', dim: '#84a8a1', accent: '#2ee6a8', accent2: '#22d3ee' },
    ember:    { bg: '#120806', surface: '#1d100c', line: '#3a201a', text: '#fbe9e2', dim: '#b39287', accent: '#ff6b35', accent2: '#ffb020' },
    slate:    { bg: '#101216', surface: '#181b21', line: '#2a2f38', text: '#eceef2', dim: '#9aa2ae', accent: '#7aa2f7', accent2: '#c084fc' },
    contrast: { bg: '#000000', surface: '#0b0b0b', line: '#3a3a3a', text: '#ffffff', dim: '#c8c8c8', accent: '#ffd400', accent2: '#00e5ff' }
  };
  var UA_LIST = {
    '': 'По умолчанию (Chromium)',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36': 'Chrome · Windows',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36': 'Chrome · macOS',
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36': 'Chrome · Android',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1': 'Safari · iPhone'
  };
  var ENGINES = {
    google: { label: 'G', url: 'https://www.google.com/search?q=', color: '#4285f4' },
    ddg: { label: 'D', url: 'https://duckduckgo.com/?q=', color: '#de5833' }
  };
  var LS_KEY = 'nx_ui_prefs';

  var prefs = { theme: 'midnight', accent: '', radius: 12, density: 100, quality: 55, fps: 15, fit: 'contain', glow: 50, grid: false, engine: 'google', proxy: '' };
  try {
    var saved = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    Object.keys(prefs).forEach(function (k) { if (saved[k] !== undefined) prefs[k] = saved[k]; });
  } catch (e) {}
  if (!THEMES[prefs.theme]) prefs.theme = 'midnight';
  if (!ENGINES[prefs.engine]) prefs.engine = 'google';
  prefs.quality = Math.max(30, Math.min(90, +prefs.quality || 55));
  prefs.fps = Math.max(10, Math.min(30, +prefs.fps || 15));
  function savePrefs() { try { localStorage.setItem(LS_KEY, JSON.stringify(prefs)); } catch (e) {} }

  var qs = new URLSearchParams(location.search);
  var sid = qs.get('sid') || '';
  var token = qs.get('token') || '';
  if (!token) { try { if (sessionStorage.getItem('nx_sid') === sid) token = sessionStorage.getItem('nx_tok') || ''; } catch (e) {} }
  if (sid && token) { try { sessionStorage.setItem('nx_sid', sid); sessionStorage.setItem('nx_tok', token); } catch (e) {} }

  /* ================= СТИЛИ ================= */
  var style = document.createElement('style');
  document.head.appendChild(style);
  function paint() {
    var t = THEMES[prefs.theme] || THEMES.midnight;
    var a = prefs.accent || t.accent;
    var d = prefs.density / 100;
    var pad = Math.round(10 * d), gap = Math.round(8 * d), fs = Math.max(11, Math.round(13 * d));
    style.textContent =
      ':root{--bg:' + t.bg + ';--sf:' + t.surface + ';--ln:' + t.line + ';--tx:' + t.text + ';--dm:' + t.dim + ';--ac:' + a + ';--ac2:' + t.accent2 + ';--r:' + prefs.radius + 'px;--pad:' + pad + 'px;--gap:' + gap + 'px;--fs:' + fs + 'px}' +
      'html,body{background:var(--bg)!important;color:var(--tx)!important;margin:0;padding:0}' +
      '*{box-sizing:border-box;scrollbar-width:thin;scrollbar-color:var(--ac) var(--bg)}' +
      '*::-webkit-scrollbar{width:9px;height:9px}*::-webkit-scrollbar-track{background:var(--bg)}' +
      '*::-webkit-scrollbar-thumb{background:linear-gradient(var(--ac),var(--ac2));border-radius:99px;border:2px solid var(--bg)}' +

      '#nx-shell{display:flex;flex-direction:column;height:100vh;height:100dvh;overflow:hidden;font:' + fs + 'px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}' +

      /* строка вкладок */
      '#nx-tabs{flex:0 0 auto;display:flex;align-items:center;gap:6px;padding:8px 10px 0;background:linear-gradient(180deg,var(--sf),var(--bg));border-bottom:1px solid var(--ln)}' +
      '.nx-dots{display:flex;gap:5px;margin:0 6px 8px 2px}' +
      '.nx-dots i{width:10px;height:10px;border-radius:50%;display:block}' +
      '.nx-dots i:nth-child(1){background:#ff5f57}.nx-dots i:nth-child(2){background:#febc2e}.nx-dots i:nth-child(3){background:#28c840}' +
      '#nx-tab{display:flex;align-items:center;gap:8px;max-width:260px;min-width:120px;padding:8px 14px;border-radius:12px 12px 0 0;background:var(--bg);border:1px solid var(--ln);border-bottom:none;color:var(--tx);font-size:calc(var(--fs) - 1px);position:relative;top:1px}' +
      '#nx-tab img{width:16px;height:16px;border-radius:4px;flex:0 0 auto;background:var(--sf)}' +
      '#nx-tab span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '#nx-tab-spin{width:12px;height:12px;border-radius:50%;border:2px solid var(--ln);border-top-color:var(--ac);display:none;flex:0 0 auto}' +
      '#nx-tab.loading #nx-tab-spin{display:block;animation:nxspin .8s linear infinite}' +
      '#nx-tab.loading img{display:none}' +
      '@keyframes nxspin{to{transform:rotate(360deg)}}' +
      '#nx-newtab{width:30px;height:30px;margin-bottom:6px;border-radius:9px;border:1px solid transparent;background:transparent;color:var(--dm);font-size:17px;cursor:pointer;transition:.15s}' +
      '#nx-newtab:hover{background:var(--sf);border-color:var(--ln);color:var(--tx)}' +
      '.nx-spacer{flex:1 1 auto}' +
      '#nx-panel-btn{width:32px;height:32px;margin-bottom:6px;border-radius:9px;border:1px solid var(--ln);background:var(--sf);color:var(--dm);cursor:pointer;display:grid;place-items:center;transition:.15s}' +
      '#nx-panel-btn:hover,#nx-panel-btn.on{color:var(--tx);border-color:var(--ac)}' +
      '#nx-panel-btn svg{width:16px;height:16px}' +

      /* тулбар */
      '#nx-bar{flex:0 0 auto;display:flex;align-items:center;gap:var(--gap);padding:var(--pad);background:var(--bg);border-bottom:1px solid var(--ln)}' +
      '.nx-btn{padding:8px 12px;border-radius:10px;border:1px solid var(--ln);background:var(--sf);color:var(--tx);font:600 var(--fs)/1 inherit;cursor:pointer;transition:.15s;white-space:nowrap;display:inline-flex;align-items:center;gap:7px}' +
      '.nx-btn:hover:not(:disabled){border-color:var(--ac);color:#fff;transform:translateY(-1px)}' +
      '.nx-btn:disabled{opacity:1;cursor:not-allowed;background:var(--bg);border-style:dashed;border-color:var(--ln);color:var(--dm);box-shadow:none;transform:none}' +
      '.nx-btn.pri{background:linear-gradient(135deg,var(--ac),var(--ac2));border-color:transparent;color:#fff}' +
      '.nx-btn.dgr{border-color:#5c2a2e;color:#ffb4ba}' +
      '.nx-btn.dgr:hover{border-color:#f85149!important;color:#fff!important;background:#2a1214}' +
      '.nx-navbtn{width:34px;height:34px;padding:0;justify-content:center;font-size:15px}' +
      '#nx-addr{flex:1 1 auto;min-width:140px;display:flex;align-items:center;gap:8px;padding:0 6px 0 12px;height:38px;border-radius:99px;border:1px solid var(--ln);background:var(--sf);transition:.15s}' +
      '#nx-addr:focus-within{border-color:var(--ac);box-shadow:0 0 0 3px ' + hexA(a, 0.18) + '}' +
      '#nx-lock{display:grid;place-items:center;color:#3ddc84;flex:0 0 auto}' +
      '#nx-lock svg{width:13px;height:13px}' +
      '#nx-lock.bad{color:#e3b341}' +
      '#address{flex:1 1 auto;min-width:0;border:none;outline:none;background:transparent;color:var(--tx);font:500 var(--fs)/1 inherit}' +
      '#address::placeholder{color:var(--dm)}' +
      '#nx-engine{width:26px;height:26px;flex:0 0 auto;border-radius:8px;border:none;cursor:pointer;font:800 12px/1 inherit;color:#fff;background:' + ENGINES[prefs.engine].color + ';transition:.15s}' +
      '#nx-engine:hover{transform:scale(1.08)}' +
      '#nx-go{flex:0 0 auto}' +
      '#nx-timer{display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:99px;border:1px solid var(--ln);background:var(--sf);font:700 calc(var(--fs) - 1px)/1 ui-monospace,Menlo,monospace}' +
      '#nx-timer.warn{border-color:#e3b341;color:#e3b341}' +
      '#nx-timer.crit{border-color:#f85149;color:#f85149;animation:nxpulse .8s infinite}' +
      '@keyframes nxpulse{50%{opacity:.55}}' +
      '#nx-ring{width:20px;height:20px;transform:rotate(-90deg)}' +
      '#nx-ring circle{fill:none;stroke-width:3}#nx-ring .bgc{stroke:var(--ln)}#nx-ring .fgc{stroke:var(--ac);stroke-linecap:round;transition:stroke-dashoffset .9s linear}' +

      /* полоса загрузки */
      '#nx-load{height:2px;background:transparent;position:relative;overflow:hidden;flex:0 0 auto}' +
      '#nx-load.on{background:var(--ln)}' +
      '#nx-load.on i{position:absolute;left:-40%;top:0;bottom:0;width:40%;background:linear-gradient(90deg,var(--ac),var(--ac2));animation:nxload 1.1s ease-in-out infinite}' +
      '@keyframes nxload{0%{left:-40%}100%{left:100%}}' +

      /* сцена */
      '#nx-main{flex:1 1 auto;display:flex;min-height:0;position:relative}' +
      '#nx-stage{flex:1 1 auto;position:relative;min-width:0;display:flex;align-items:center;justify-content:center;overflow:hidden;background:radial-gradient(120% 120% at 50% 0%,var(--sf),var(--bg))}' +
      (prefs.grid ? '#nx-stage:before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.14;background-image:linear-gradient(var(--ln) 1px,transparent 1px),linear-gradient(90deg,var(--ln) 1px,transparent 1px);background-size:40px 40px}' : '') +
      '#browser-screen{max-width:100%;max-height:100%;width:auto;height:auto;display:block;border-radius:var(--r);object-fit:' + prefs.fit + ';box-shadow:0 0 ' + prefs.glow + 'px ' + Math.round(prefs.glow / 3) + 'px ' + hexA(a, 0.33) + ',0 18px 50px rgba(0,0,0,.6);outline:none;touch-action:none;background:#000}' +

      /* панель настроек */
      '#nx-panel{position:absolute;top:0;right:0;bottom:0;width:320px;max-width:88vw;background:var(--sf);border-left:1px solid var(--ln);overflow-y:auto;padding:var(--pad);display:flex;flex-direction:column;gap:var(--gap);transform:translateX(105%);transition:transform .28s cubic-bezier(.2,.8,.3,1);z-index:9;box-shadow:-18px 0 50px rgba(0,0,0,.55)}' +
      '#nx-panel.on{transform:none}' +
      '.nx-grp{border:1px solid var(--ln);border-radius:calc(var(--r) + 2px);padding:var(--pad);background:linear-gradient(160deg,var(--sf),var(--bg))}' +
      '.nx-grp>h4{margin:0 0 8px;font:700 10.5px/1.2 inherit;letter-spacing:.12em;text-transform:uppercase;color:var(--ac);display:flex;align-items:center;gap:8px}' +
      '.nx-grp>h4:after{content:"";flex:1;height:1px;background:linear-gradient(90deg,var(--ln),transparent)}' +
      '.nx-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:7px 0;font-size:var(--fs)}' +
      '.nx-row label{color:var(--dm);flex:1;min-width:0}' +
      '.nx-row output{color:var(--tx);font-variant-numeric:tabular-nums;font-weight:700;min-width:44px;text-align:right}' +
      '.nx-ctl{width:100%;accent-color:var(--ac);background:transparent}' +
      'select.nx-ctl,input[type=text].nx-ctl{padding:8px 10px;border-radius:10px;border:1px solid var(--ln);background:var(--bg);color:var(--tx);font-size:var(--fs)}' +
      'input[type=color].nx-ctl{height:32px;padding:2px;border:1px solid var(--ln);border-radius:9px;background:var(--bg)}' +
      '.nx-lock{font-size:9.5px;padding:2px 7px;border-radius:99px;background:#2a2210;color:#e3b341;border:1px solid #4a3a12}' +
      '.nx-free{font-size:9.5px;padding:2px 7px;border-radius:99px;background:#0d2418;color:#3ddc84;border:1px solid #1c4a30}' +

      /* статус-строка */
      '#nx-status{flex:0 0 auto;display:flex;align-items:center;gap:12px;padding:6px 12px;border-top:1px solid var(--ln);background:var(--sf);font:600 calc(var(--fs) - 2px)/1 ui-monospace,Menlo,monospace;color:var(--dm);flex-wrap:wrap}' +
      '#nx-status .chip{display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:99px;border:1px solid var(--ln);background:var(--bg)}' +
      '#nx-status .chip i{width:6px;height:6px;border-radius:50%;background:#3ddc84;box-shadow:0 0 7px #3ddc84;display:block}' +
      '#nx-status .chip.plan{color:var(--ac);border-color:var(--ac)}' +
      '#nx-status .dim{opacity:.65}' +
      '#nx-status .sp{flex:1}' +

      /* оверлей, модалка, тост */
      '#nx-ov{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;background:linear-gradient(160deg,' + hexA(t.bg, 0.95) + ',' + hexA(t.surface, 0.97) + ');backdrop-filter:blur(8px);z-index:5}' +
      '#nx-ov.off{display:none}' +
      '#nx-ov .card{max-width:440px}' +
      '#nx-ov h3{margin:0 0 8px;font-size:20px}' +
      '#nx-ov p{margin:0 0 16px;color:var(--dm);font-size:14px;line-height:1.6}' +
      '#nx-spin{width:38px;height:38px;margin:0 auto 16px;border-radius:50%;border:3px solid var(--ln);border-top-color:var(--ac);animation:nxspin 1s linear infinite}' +
      '#nx-cfm{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:rgba(3,6,10,.72);backdrop-filter:blur(6px)}' +
      '#nx-cfm.on{display:flex}' +
      '#nx-cfm .box{width:min(420px,calc(100vw - 32px));padding:24px;border-radius:18px;border:1px solid var(--ln);background:linear-gradient(170deg,var(--sf),var(--bg));box-shadow:0 30px 80px rgba(0,0,0,.6);text-align:center}' +
      '#nx-cfm h3{margin:0 0 8px;font-size:18px}' +
      '#nx-cfm p{margin:0 0 18px;color:var(--dm);font-size:13.5px;line-height:1.6}' +
      '#nx-cfm .row{display:flex;gap:10px;justify-content:center}' +
      '#nx-toast{position:fixed;left:50%;bottom:64px;transform:translateX(-50%) translateY(20px);z-index:99;padding:11px 18px;border-radius:99px;border:1px solid var(--ln);background:var(--sf);color:var(--tx);font:600 13px/1 inherit;opacity:0;pointer-events:none;transition:.25s;box-shadow:0 12px 34px rgba(0,0,0,.5)}' +
      '#nx-toast.on{opacity:1;transform:translateX(-50%) translateY(0)}' +
      '@media(max-width:700px){#nx-tab{min-width:80px}#nx-timer span.lbl{display:none}#nx-status .dim{display:none}}';
  }
  function hexA(hex, a) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-f]{6}$/i.test(h)) return 'rgba(79,124,255,' + a + ')';
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  paint();

  /* ================= КАРКАС ================= */
  function purgeDupes() {
    ['nx-shell', 'nx-toast', 'nx-cfm'].forEach(function (id) {
      var olds = document.querySelectorAll('#' + id);
      for (var i = 0; i < olds.length; i++) olds[i].remove();
    });
    ['btn-end', 'nav-back', 'nav-forward', 'nav-reload', 'nav-home', 'address-form', 'address', 'nx-engine', 'nx-timer', 'nx-clock', 'nx-node', 'nx-toggle', 'nx-panel', 'nx-stage', 'nx-ov', 'ov-title', 'ov-text', 'nx-spin', 'nx-ov-btn', 'browser-screen'].forEach(function (id) {
      var els = document.querySelectorAll('#' + id);
      for (var i = 0; i < els.length - 1; i++) els[i].remove();
    });
  }

  function ensureShell() {
    purgeDupes();
    var oldCanvas = document.getElementById('browser-screen');
    var canvas = oldCanvas || document.createElement('canvas');
    if (!oldCanvas) { canvas.id = 'browser-screen'; canvas.width = 1280; canvas.height = 800; }
    canvas.tabIndex = 0;

    Array.prototype.slice.call(document.body.children).forEach(function (n) {
      if (n.tagName === 'SCRIPT' || n.tagName === 'STYLE' || n.id === 'nx-info-btn' || n.id === 'nx-info-sc') return;
      n.style.display = 'none';
    });

    var shell = document.createElement('div');
    shell.id = 'nx-shell';
    shell.innerHTML =
      '<div id="nx-tabs">' +
        '<span class="nx-dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
        '<div id="nx-tab"><img id="nx-fav" alt="" width="16" height="16"><span id="nx-tab-title">Новая вкладка</span><span id="nx-tab-spin"></span></div>' +
        '<button id="nx-newtab" title="Новая вкладка (Ctrl+H)">+</button>' +
        '<span class="nx-spacer"></span>' +
        '<button id="nx-panel-btn" title="Настройки сессии"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 00.34 1.87l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.7 1.7 0 00-1.87-.34 1.7 1.7 0 00-1 1.55V21a2 2 0 11-4 0v-.09a1.7 1.7 0 00-1-1.55 1.7 1.7 0 00-1.87.34l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.7 1.7 0 00.34-1.87 1.7 1.7 0 00-1.55-1H3a2 2 0 110-4h.09a1.7 1.7 0 001.55-1 1.7 1.7 0 00-.34-1.87l-.06-.06a2 2 0 112.83-2.83l.06.06a1.7 1.7 0 001.87.34h0a1.7 1.7 0 001-1.55V3a2 2 0 114 0v.09a1.7 1.7 0 001 1.55h0a1.7 1.7 0 001.87-.34l.06-.06a2 2 0 112.83 2.83l-.06.06a1.7 1.7 0 00-.34 1.87v0a1.7 1.7 0 001.55 1H21a2 2 0 110 4h-.09a1.7 1.7 0 00-1.55 1z"/></svg></button>' +
      '</div>' +
      '<div id="nx-bar">' +
        '<button class="nx-btn nx-navbtn" id="nav-back" title="Назад">←</button>' +
        '<button class="nx-btn nx-navbtn" id="nav-forward" title="Вперёд">→</button>' +
        '<button class="nx-btn nx-navbtn" id="nav-reload" title="Обновить (F5)">⟳</button>' +
        '<button class="nx-btn nx-navbtn" id="nav-home" title="Домой (Ctrl+H)">⌂</button>' +
        '<form id="address-form"><div id="nx-addr">' +
          '<span id="nx-lock" title="Соединение защищено"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg></span>' +
          '<input id="address" type="text" placeholder="Запрос в Google или адрес сайта" autocomplete="off" spellcheck="false">' +
          '<button type="button" id="nx-engine" title="Сменить поисковый движок">G</button>' +
          '<button class="nx-btn pri" id="nx-go" type="submit">Перейти</button>' +
        '</div></form>' +
        '<div id="nx-timer"><svg id="nx-ring" viewBox="0 0 24 24"><circle class="bgc" cx="12" cy="12" r="10"></circle><circle class="fgc" cx="12" cy="12" r="10" stroke-dasharray="62.83" stroke-dashoffset="0"></circle></svg><span id="nx-clock">--:--</span></div>' +
        '<button class="nx-btn dgr" id="btn-end">Завершить</button>' +
      '</div>' +
      '<div id="nx-load"><i></i></div>' +
      '<div id="nx-main"><div id="nx-stage">' +
        '<div id="nx-ov"><div class="card"><div id="nx-spin"></div><h3 id="ov-title">Подключаюсь к сессии</h3><p id="ov-text">Запускаю Chromium и получаю первый кадр потока.</p><button class="nx-btn pri" id="nx-ov-btn" style="display:none">Создать новую сессию</button></div></div>' +
      '</div><aside id="nx-panel"></aside></div>' +
      '<div id="nx-status">' +
        '<span class="chip"><i></i><span id="nx-st-node">узел…</span></span>' +
        '<span class="chip plan" id="nx-st-plan">free</span>' +
        '<span class="sp"></span>' +
        '<span class="chip" id="nx-st-fps">— fps</span>' +
        '<span class="chip" id="nx-st-ping">— ms</span>' +
        '<span class="sp"></span>' +
        '<span class="dim">данные сессии уничтожаются при завершении</span>' +
      '</div>';
    document.body.appendChild(shell);
    document.getElementById('nx-stage').insertBefore(canvas, document.getElementById('nx-ov'));

    var toast = document.createElement('div');
    toast.id = 'nx-toast';
    document.body.appendChild(toast);

    var cfm = document.createElement('div');
    cfm.id = 'nx-cfm';
    cfm.innerHTML = '<div class="box"><h3>Завершить сессию?</h3><p>Браузер закроется, а все данные сессии — cookie, кеш, история, формы — будут уничтожены без возможности восстановления.</p><div class="row"><button class="nx-btn dgr" id="cfm-yes">Да, завершить</button><button class="nx-btn" id="cfm-no">Отмена</button></div></div>';
    document.body.appendChild(cfm);
    return canvas;
  }
  var canvas = ensureShell();
  var ctx = canvas.getContext('2d', { alpha: false });
  var $ = function (id) { return document.getElementById(id); };

  var toastT = 0;
  function toast(m) { var el = $('nx-toast'); if (!el) return; el.textContent = m; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { el.classList.remove('on'); }, 2400); }
  function overlay(t, x, btn, spin) { $('ov-title').textContent = t; $('ov-text').textContent = x; $('nx-spin').style.display = spin === false ? 'none' : 'block'; $('nx-ov-btn').style.display = btn ? 'inline-block' : 'none'; $('nx-ov').classList.remove('off'); }
  function hideOverlay() { $('nx-ov').classList.add('off'); }
  function setLoading(on) { var l = $('nx-load'); if (l) l.classList.toggle('on', !!on); var tb = $('nx-tab'); if (tb) tb.classList.toggle('loading', !!on); }

  if (!/^[a-f0-9]{12}$/.test(sid)) {
    overlay('Ссылка на сессию недействительна', 'Идентификатор сессии отсутствует или повреждён. Создайте новую сессию с главной страницы.', true, false);
    $('nx-ov-btn').onclick = function () { location.assign('/'); };
    return;
  }

  /* ================= API ================= */
  var dead = false;
  function api(path, method, body) {
    var h = {};
    if (token) h['x-nexus-session-token'] = token;
    if (body) h['content-type'] = 'application/json';
    return fetch('/api/session/' + sid + path, { method: method || 'GET', headers: h, credentials: 'same-origin', cache: 'no-store', body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (r.status === 404 || r.status === 410) { kill(d.error || 'Сессия завершена и удалена.'); throw new Error('ended'); }
          if (!r.ok) throw new Error(d.error || 'HTTP ' + r.status);
          return d;
        });
      });
  }
  function kill(msg) {
    if (dead) return;
    dead = true;
    clearInterval(statT); clearInterval(clockT);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    try { sessionStorage.removeItem('nx_sid'); sessionStorage.removeItem('nx_tok'); } catch (e) {}
    overlay('Сессия завершена', msg + ' Все данные сессии уничтожены без возможности восстановления.', true, false);
    $('nx-ov-btn').onclick = function () { location.assign('/'); };
  }

  var state = { perks: { customization: false, proxy: false, serverChoice: false }, plan: 'free', settings: {}, resolutions: [[1280, 800]], total: 0, node: null, nodes: [], startUrl: '', fpsMin: 10, fpsMax: 25 };

  /* ================= ПАНЕЛЬ ================= */
  function buildPanel() {
    var p = $('nx-panel');
    var paid = state.perks.customization;
    var lock = paid ? '' : '<span class="nx-lock">PRO</span>';
    var dis = paid ? '' : ' disabled';
    var fMin = state.fpsMin || 10, fMax = state.fpsMax || 25;
    var resOpts = state.resolutions.map(function (r) {
      return '<option value="' + r[0] + 'x' + r[1] + '"' + ((state.settings.width === r[0] && state.settings.height === r[1]) ? ' selected' : '') + '>' + r[0] + '×' + r[1] + '</option>';
    }).join('');
    var uaOpts = Object.keys(UA_LIST).map(function (k) {
      return '<option value="' + k.replace(/"/g, '&quot;') + '"' + ((state.settings.userAgent || '') === k ? ' selected' : '') + '>' + UA_LIST[k] + '</option>';
    }).join('');
    var themeOpts = Object.keys(THEMES).map(function (k) {
      return '<option value="' + k + '"' + (prefs.theme === k ? ' selected' : '') + '>' + k + '</option>';
    }).join('');
    var nodeOpts = (state.nodes || []).map(function (n) {
      var mark = n.online ? (n.busy ? ' · занят' : ' · свободен') : ' · офлайн';
      return '<option value="' + n.id + '"' + (state.node && state.node.id === n.id ? ' selected' : '') + '>' + n.label + ' · ' + (n.tier === 'paid' ? 'Pro' : 'Free') + mark + '</option>';
    }).join('') || '<option>серверы загружаются…</option>';

    p.innerHTML =
      '<div class="nx-grp"><h4>Сессия</h4>' +
        '<div class="nx-row"><label>Тариф</label><output>' + state.plan + '</output></div>' +
        '<div class="nx-row"><label>Осталось</label><output id="o-left">--:--</output></div>' +
        '<div class="nx-row"><label>В работе</label><output id="o-elapsed">00:00</output></div>' +
        '<div class="nx-row"><label>Простой до</label><output>' + Math.round((state.idleTimeoutSec || 0) / 60) + ' мин</output></div>' +
        '<div class="nx-row"><label>Узел</label><output id="o-node">' + (state.node ? state.node.label : '—') + '</output></div>' +
      '</div>' +
      '<div class="nx-grp"><h4>Тема <span class="nx-free">FREE</span></h4>' +
        '<div class="nx-row"><label>Палитра</label></div><select class="nx-ctl" id="c-theme">' + themeOpts + '</select>' +
        '<div class="nx-row"><label>Акцент</label><input type="color" class="nx-ctl" id="c-accent" value="' + (prefs.accent || THEMES[prefs.theme].accent) + '"></div>' +
      '</div>' +
      '<div class="nx-grp"><h4>Оформление ' + lock + '</h4>' +
        '<div class="nx-row"><label>Скругление</label><output id="o-radius">' + prefs.radius + 'px</output></div>' +
        '<input type="range" class="nx-ctl" id="c-radius" min="0" max="26" step="1" value="' + prefs.radius + '"' + dis + '>' +
        '<div class="nx-row"><label>Плотность</label><output id="o-density">' + prefs.density + '%</output></div>' +
        '<input type="range" class="nx-ctl" id="c-density" min="80" max="130" step="5" value="' + prefs.density + '"' + dis + '>' +
        '<div class="nx-row"><label>Свечение</label><output id="o-glow">' + prefs.glow + '</output></div>' +
        '<input type="range" class="nx-ctl" id="c-glow" min="0" max="120" step="5" value="' + prefs.glow + '"' + dis + '>' +
        '<div class="nx-row"><label>Сетка на фоне</label><input type="checkbox" id="c-grid"' + (prefs.grid ? ' checked' : '') + dis + '></div>' +
      '</div>' +
      '<div class="nx-grp"><h4>Поток кадров <span class="nx-free">FREE</span></h4>' +
        '<div class="nx-row"><label>Качество</label><output id="o-quality">' + prefs.quality + '</output></div>' +
        '<input type="range" class="nx-ctl" id="c-quality" min="30" max="90" step="5" value="' + prefs.quality + '">' +
        '<div class="nx-row"><label>Плавность</label><output id="o-fps">' + prefs.fps.toFixed(0) + ' fps</output></div>' +
        '<input type="range" class="nx-ctl" id="c-fps" min="' + fMin + '" max="' + fMax + '" step="1" value="' + prefs.fps + '">' +
        '<div class="nx-row"><label>Вписывание</label></div>' +
        '<select class="nx-ctl" id="c-fit"><option value="contain"' + (prefs.fit === 'contain' ? ' selected' : '') + '>Целиком</option><option value="cover"' + (prefs.fit === 'cover' ? ' selected' : '') + '>Заполнить</option></select>' +
      '</div>' +
      '<div class="nx-grp"><h4>Браузер ' + lock + '</h4>' +
        '<div class="nx-row"><label>Разрешение</label></div><select class="nx-ctl" id="c-res"' + dis + '>' + resOpts + '</select>' +
        '<div class="nx-row"><label>User-Agent</label></div><select class="nx-ctl" id="c-ua"' + dis + '>' + uaOpts + '</select>' +
      '</div>' +
      '<div class="nx-grp"><h4>Прокси ' + (state.perks.proxy ? '' : '<span class="nx-lock">PRO</span>') + '</h4>' +
        '<input type="text" class="nx-ctl" id="c-proxy" placeholder="host:port или host:port:логин:пароль" value="' + (prefs.proxy || '').replace(/"/g, '&quot;') + '"' + (state.perks.proxy ? '' : ' disabled') + '>' +
        '<div class="nx-row" style="margin-top:8px"><button class="nx-btn pri" id="c-proxy-apply"' + (state.perks.proxy ? '' : ' disabled') + '>Применить</button><button class="nx-btn" id="c-proxy-off"' + (state.perks.proxy ? '' : ' disabled') + '>Без прокси</button></div>' +
        '<div class="nx-row"><label>Статус</label><output id="o-proxy">' + (state.settings.proxy ? 'включён' : 'выключен') + '</output></div>' +
      '</div>' +
      '<div class="nx-grp"><h4>Сервер ' + (state.perks.serverChoice ? '' : '<span class="nx-lock">PRO</span>') + '</h4>' +
        '<select class="nx-ctl" id="c-node"' + (state.perks.serverChoice ? '' : ' disabled') + '>' + nodeOpts + '</select>' +
        '<div class="nx-row" style="margin-top:8px"><button class="nx-btn pri" id="c-node-go"' + (state.perks.serverChoice ? '' : ' disabled') + '>Переключить</button><button class="nx-btn" id="c-node-refresh">Обновить</button></div>' +
      '</div>' +
      '<div class="nx-grp"><h4>Действия</h4>' +
        '<div class="nx-row"><button class="nx-btn" id="c-reset">Сброс</button><button class="nx-btn" id="c-random">Случайно</button><button class="nx-btn" id="c-export">Экспорт</button></div>' +
        '<div class="nx-row" style="margin-top:8px"><button class="nx-btn dgr" id="c-end" style="width:100%">Завершить и уничтожить данные</button></div>' +
      '</div>';
    wirePanel();
  }

  function applyServerSettings(patch, note) {
    return api('/settings', 'POST', patch).then(function (d) {
      if (d.settings) state.settings = d.settings;
      if (note) toast(note);
      return d;
    }).catch(function (e) { if (e.message !== 'ended') toast('Не применено: ' + e.message); });
  }

  function wirePanel() {
    var on = function (id, ev, fn) { var el = $(id); if (el) el.addEventListener(ev, fn); };
    on('c-theme', 'change', function (e) { prefs.theme = e.target.value; prefs.accent = ''; savePrefs(); paint(); buildPanel(); });
    on('c-accent', 'input', function (e) { prefs.accent = e.target.value; savePrefs(); paint(); });
    on('c-radius', 'input', function (e) { prefs.radius = +e.target.value; $('o-radius').textContent = prefs.radius + 'px'; savePrefs(); paint(); });
    on('c-density', 'input', function (e) { prefs.density = +e.target.value; $('o-density').textContent = prefs.density + '%'; savePrefs(); paint(); });
    on('c-glow', 'input', function (e) { prefs.glow = +e.target.value; $('o-glow').textContent = prefs.glow; savePrefs(); paint(); });
    on('c-grid', 'change', function (e) { prefs.grid = e.target.checked; savePrefs(); paint(); });
    on('c-quality', 'input', function (e) { prefs.quality = +e.target.value; $('o-quality').textContent = prefs.quality; savePrefs(); });
    on('c-quality', 'change', function () { applyServerSettings({ quality: prefs.quality }); });
    on('c-fps', 'input', function (e) {
      prefs.fps = Math.max(state.fpsMin || 10, Math.min(state.fpsMax || 25, +e.target.value));
      $('o-fps').textContent = prefs.fps.toFixed(0) + ' fps'; savePrefs();
    });
    on('c-fps', 'change', function () { applyServerSettings({ fps: prefs.fps }, 'Плавность: ' + prefs.fps.toFixed(0) + ' fps'); });
    on('c-fit', 'change', function (e) { prefs.fit = e.target.value; savePrefs(); paint(); });
    on('c-res', 'change', function (e) { var wh = e.target.value.split('x'); applyServerSettings({ width: +wh[0], height: +wh[1] }, 'Разрешение применено'); });
    on('c-ua', 'change', function (e) { applyServerSettings({ userAgent: e.target.value }, 'User-Agent применён'); });
    on('c-proxy-apply', 'click', function () {
      prefs.proxy = $('c-proxy').value.trim(); savePrefs();
      if (!prefs.proxy) { toast('Укажите прокси'); return; }
      applyServerSettings({ proxy: prefs.proxy }, 'Прокси применён').then(function () { $('o-proxy').textContent = state.settings.proxy ? 'включён' : 'выключен'; });
    });
    on('c-proxy-off', 'click', function () { prefs.proxy = ''; savePrefs(); $('c-proxy').value = ''; applyServerSettings({ proxy: '' }, 'Прокси отключён').then(function () { $('o-proxy').textContent = 'выключен'; }); });
    on('c-node-refresh', 'click', loadNodes);
    on('c-node-go', 'click', function () {
      var id = $('c-node').value;
      if (!id || (state.node && id === state.node.id)) { toast('Этот сервер уже используется'); return; }
      askEnd(function () { switchNode(id); }, 'Переключить сервер? Текущая сессия будет завершена и её данные уничтожены.');
    });
    on('c-reset', 'click', function () {
      prefs = { theme: 'midnight', accent: '', radius: 12, density: 100, quality: 55, fps: 15, fit: 'contain', glow: 50, grid: false, engine: prefs.engine, proxy: '' };
      savePrefs(); paint(); buildPanel(); applyServerSettings({ quality: 55, fps: 15 }); toast('Настройки сброшены');
    });
    on('c-random', 'click', function () {
      var keys = Object.keys(THEMES);
      prefs.theme = keys[Math.floor(Math.random() * keys.length)];
      prefs.accent = '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
      prefs.radius = Math.floor(Math.random() * 27);
      prefs.density = 80 + Math.floor(Math.random() * 11) * 5;
      prefs.glow = Math.floor(Math.random() * 25) * 5;
      prefs.grid = Math.random() > 0.5;
      savePrefs(); paint(); buildPanel(); toast('Случайное оформление');
    });
    on('c-export', 'click', function () {
      var blob = new Blob([JSON.stringify({ plan: state.plan, node: state.node, settings: state.settings, ui: prefs }, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'nexus-session-settings.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
      toast('Настройки сохранены в файл');
    });
    on('c-end', 'click', function () { askEnd(doEnd); });
  }

  /* ================= МОДАЛКА ПОДТВЕРЖДЕНИЯ ================= */
  var cfmCb = null;
  function askEnd(cb, text) {
    var box = $('nx-cfm');
    if (!box) { cb(); return; }
    if (text) box.querySelector('p').textContent = text;
    cfmCb = cb;
    box.classList.add('on');
  }
  function closeCfm() { $('nx-cfm').classList.remove('on'); cfmCb = null; }
  $('cfm-yes').addEventListener('click', function () { var cb = cfmCb; closeCfm(); if (cb) cb(); });
  $('cfm-no').addEventListener('click', closeCfm);
  $('nx-cfm').addEventListener('click', function (e) { if (e.target === $('nx-cfm')) closeCfm(); });
  function doEnd() {
    overlay('Уничтожаю данные', 'Закрываю браузер и стираю всё содержимое сессии.', false, true);
    api('', 'DELETE').then(function () { kill('Сессия закрыта по вашему запросу.'); }).catch(function () { kill('Сессия закрыта.'); });
  }
  function switchNode(id) {
    overlay('Переключаю сервер', 'Завершаю текущую сессию и запускаю новую на выбранном сервере.', false, true);
    api('', 'DELETE').catch(function () {}).then(function () {
      dead = true; clearInterval(statT); clearInterval(clockT);
      return fetch('/api/session', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-nexus-origin': location.origin }, body: JSON.stringify({ nodeId: id, settings: { width: state.settings.width, height: state.settings.height, quality: prefs.quality, fps: prefs.fps, proxy: prefs.proxy, userAgent: state.settings.userAgent } }) });
    }).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'HTTP ' + r.status); return d; }); })
      .then(function (d) { location.assign(d.shellUrl || d.url); })
      .catch(function (e) { dead = false; overlay('Не удалось переключить', e.message, true, false); $('nx-ov-btn').onclick = function () { location.assign('/'); }; });
  }

  /* ================= ТАЙМЕР ================= */
  var clockT = 0, endsAt = 0, startedAt = Date.now();
  function fmt(sec) { sec = Math.max(0, Math.floor(sec)); var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60, p = function (n) { return String(n).padStart(2, '0'); }; return h > 0 ? h + ':' + p(m) + ':' + p(s) : p(m) + ':' + p(s); }
  function tick() {
    if (dead) return;
    var left = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
    var el = $('nx-clock'), box = $('nx-timer');
    if (el) el.textContent = fmt(left);
    if ($('o-left')) $('o-left').textContent = fmt(left);
    if ($('o-elapsed')) $('o-elapsed').textContent = fmt((Date.now() - startedAt) / 1000);
    var frac = state.total > 0 ? left / state.total : 0;
    var ring = document.querySelector('#nx-ring .fgc');
    if (ring) ring.setAttribute('stroke-dashoffset', String((62.83 * (1 - frac)).toFixed(2)));
    if (box) { box.classList.toggle('warn', left <= 300 && left > 60); box.classList.toggle('crit', left <= 60); }
    if (left <= 0) { api('', 'DELETE').catch(function () {}); kill('Время сессии истекло.'); }
  }

  /* ================= ПОТОК КАДРОВ + ЗАМЕР FPS ================= */
  var seq = 0, firstFrame = false, drawing = false;
  var fpsFrames = 0, fpsLast = Date.now(), pingMs = 0;
  function b64Blob(b64) {
    var bin = atob(b64), n = bin.length, arr = new Uint8Array(n);
    for (var i = 0; i < n; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: 'image/jpeg' });
  }
  function draw(b64) {
    if (drawing) return Promise.resolve();
    drawing = true;
    var blob = b64Blob(b64);
    var done = function () { drawing = false; };
    if (window.createImageBitmap) {
      return createImageBitmap(blob).then(function (bmp) {
        if (canvas.width !== bmp.width) canvas.width = bmp.width;
        if (canvas.height !== bmp.height) canvas.height = bmp.height;
        ctx.drawImage(bmp, 0, 0);
        bmp.close();
        fpsFrames++;
        if (!firstFrame) { firstFrame = true; hideOverlay(); canvas.focus(); }
        done();
      }).catch(function () { done(); });
    }
    return new Promise(function (res) {
      var img = new Image();
      img.onload = function () {
        if (canvas.width !== img.naturalWidth) canvas.width = img.naturalWidth;
        if (canvas.height !== img.naturalHeight) canvas.height = img.naturalHeight;
        ctx.drawImage(img, 0, 0);
        fpsFrames++;
        if (!firstFrame) { firstFrame = true; hideOverlay(); canvas.focus(); }
        URL.revokeObjectURL(img.src); done(); res();
      };
      img.onerror = function () { done(); res(); };
      img.src = URL.createObjectURL(blob);
    });
  }
  setInterval(function () {
    var now = Date.now(), dt = (now - fpsLast) / 1000;
    if (dt > 0.4) {
      var v = fpsFrames / dt;
      var el = $('nx-st-fps');
      if (el) el.textContent = v.toFixed(1) + ' fps';
      fpsFrames = 0; fpsLast = now;
    }
  }, 1000);

  function setAddr(u) {
    var a = $('address');
    if (!a || !u || document.activeElement === a) return;
    a.value = u;
    var lock = $('nx-lock');
    if (lock) lock.classList.toggle('bad', u.indexOf('https://') !== 0);
    var title = 'Новая вкладка', fav = '';
    try {
      if ((state.startUrl || '').indexOf(u) === 0) { title = 'Новая вкладка · NEXUS'; }
      else { var h = new URL(u).hostname; title = h.replace(/^www\./, ''); fav = 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(h) + '&sz=32'; }
    } catch (e) {}
    var tt = $('nx-tab-title'); if (tt) tt.textContent = title;
    var fi = $('nx-fav'); if (fi && fav) fi.src = fav;
  }
  function pump() {
    if (dead) return;
    if (document.hidden) { setTimeout(pump, 900); return; }
    var t0 = Date.now();
    api('/screenshot?since=' + seq + '&wait=1500').then(function (d) {
      pingMs = Date.now() - t0;
      var pe = $('nx-st-ping'); if (pe) pe.textContent = pingMs + ' ms';
      if (d.seq) seq = d.seq;
      if (d.url) setAddr(d.url);
      setLoading(false);
      if (d.image) return draw(d.image);
    }).catch(function () { setLoading(false); }).then(function () {
      if (dead) return;
      var elapsed = Date.now() - t0;
      var minGap = Math.max(33, Math.round(1000 / prefs.fps));
      setTimeout(pump, Math.max(20, minGap - elapsed));
    });
  }

  /* ================= СТАТУС ================= */
  var statT = 0;
  function refreshStatus() {
    if (dead) return;
    api('').then(function (d) {
      state.plan = d.plan || state.plan;
      state.perks = d.perks || state.perks;
      state.settings = d.settings || state.settings;
      state.resolutions = d.resolutions || state.resolutions;
      state.node = d.node || state.node;
      state.startUrl = d.startUrl || state.startUrl;
      state.idleTimeoutSec = d.idleTimeoutSec || 0;
      if (d.fps) { state.fpsMin = d.fps.min || 10; state.fpsMax = d.fps.max || 25; }
      state.total = (d.expiresInSec || 0) + 1;
      endsAt = Date.now() + (d.expiresInSec || 0) * 1000;
      if (d.createdAt) startedAt = d.createdAt;
      var ne = $('nx-st-node'); if (ne) ne.textContent = state.node ? state.node.label : 'узел';
      var pe = $('nx-st-plan'); if (pe) pe.textContent = state.plan;
      if ($('o-node')) $('o-node').textContent = state.node ? state.node.label : '—';
      if ($('o-proxy')) $('o-proxy').textContent = state.settings.proxy ? 'включён' : 'выключен';
      var fEl = $('c-fps');
      if (fEl) {
        fEl.min = state.fpsMin; fEl.max = state.fpsMax;
        if (+prefs.fps > state.fpsMax) { prefs.fps = state.fpsMax; savePrefs(); }
        if (+prefs.fps < state.fpsMin) { prefs.fps = state.fpsMin; savePrefs(); }
        fEl.value = prefs.fps;
        if ($('o-fps')) $('o-fps').textContent = (+prefs.fps).toFixed(0) + ' fps';
      }
      tick();
    }).catch(function (e) { if (e.message !== 'ended' && !firstFrame) overlay('Сервер недоступен', e.message, true, false); });
  }
  function loadNodes() {
    fetch('/api/nodes', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json(); })
      .then(function (d) { state.nodes = d.nodes || []; buildPanel(); }).catch(function () {});
  }

  /* ================= ВВОД ================= */
  function send(action) { if (dead) return; setLoading(true); api('/input', 'POST', action).catch(function () { setLoading(false); }); }
  function coords(e) { var r = canvas.getBoundingClientRect(); return { x: Math.round((e.clientX - r.left) * canvas.width / r.width), y: Math.round((e.clientY - r.top) * canvas.height / r.height) }; }
  canvas.addEventListener('pointerdown', function (e) { canvas.focus(); var p = coords(e); send({ action: 'click', x: p.x, y: p.y, button: e.button === 2 ? 'right' : 'left' }); e.preventDefault(); });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  canvas.addEventListener('wheel', function (e) { send({ action: 'wheel', delta_x: e.deltaX, delta_y: e.deltaY }); e.preventDefault(); }, { passive: false });
  canvas.addEventListener('keydown', function (e) {
    if (e.ctrlKey && e.key.toLowerCase() === 'l') { e.preventDefault(); $('address').focus(); $('address').select(); return; }
    if (e.ctrlKey && e.key.toLowerCase() === 'h') { e.preventDefault(); goHome(); return; }
    if (e.ctrlKey && e.key.toLowerCase() === 'r') { e.preventDefault(); send({ action: 'key', key: 'F5' }); return; }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); send({ action: 'type', text: e.key }); return; }
    e.preventDefault();
    send({ action: 'key', key: e.key, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, meta: e.metaKey });
  });

  function goHome() { send({ action: 'navigate', url: state.startUrl || (location.origin + '/start.html') }); }
  $('address-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $('address').value.trim();
    if (!v) return;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(v) || /^[\w-]+(\.[\w-]+)+([\/?#].*)?$/.test(v)) {
      send({ action: 'navigate', url: v });
    } else {
      send({ action: 'navigate', url: ENGINES[prefs.engine].url + encodeURIComponent(v) });
    }
    canvas.focus();
  });
  function paintEngine() {
    var b = $('nx-engine');
    if (!b) return;
    b.textContent = ENGINES[prefs.engine].label;
    b.style.background = ENGINES[prefs.engine].color;
    b.title = 'Поиск: ' + (prefs.engine === 'google' ? 'Google' : 'DuckDuckGo') + ' (нажми, чтобы сменить)';
  }
  $('nx-engine').addEventListener('click', function () {
    prefs.engine = prefs.engine === 'google' ? 'ddg' : 'google';
    savePrefs(); paintEngine();
    $('address').placeholder = 'Запрос в ' + (prefs.engine === 'google' ? 'Google' : 'DuckDuckGo') + ' или адрес сайта';
    toast('Поиск через ' + (prefs.engine === 'google' ? 'Google' : 'DuckDuckGo'));
  });
  paintEngine();
  $('address').placeholder = 'Запрос в ' + (prefs.engine === 'google' ? 'Google' : 'DuckDuckGo') + ' или адрес сайта';
  $('nav-back').onclick = function () { send({ action: 'key', key: 'Backspace', alt: true }); };
  $('nav-forward').onclick = function () { send({ action: 'key', key: 'ArrowRight', alt: true }); };
  $('nav-reload').onclick = function () { send({ action: 'key', key: 'F5' }); };
  $('nav-home').onclick = goHome;
  $('nx-newtab').onclick = goHome;
  $('btn-end').onclick = function () { askEnd(doEnd); };
  $('nx-panel-btn').onclick = function () {
    var p = $('nx-panel');
    p.classList.toggle('on');
    $('nx-panel-btn').classList.toggle('on', p.classList.contains('on'));
  };

  /* ================= ВЫХОД СО СТРАНИЦЫ ================= */
  function sayBye() {
    if (!sid || dead) return;
    var h = {};
    if (token) h['x-nexus-session-token'] = token;
    h['content-type'] = 'application/json';
    h['x-nexus-origin'] = location.origin;
    try { navigator.sendBeacon('/api/session/' + sid + '/bye', new Blob(['{}'], { type: 'application/json' })); } catch (e) {}
    try { fetch('/api/session/' + sid + '/bye', { method: 'POST', headers: h, credentials: 'same-origin', keepalive: true, body: '{}' }); } catch (e) {}
  }
  window.addEventListener('pagehide', sayBye);
  window.addEventListener('beforeunload', function () { clearInterval(statT); clearInterval(clockT); sayBye(); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) sayBye();
    else if (!dead) refreshStatus();
  });

  /* ================= СТАРТ ================= */
  buildPanel();
  refreshStatus();
  loadNodes();
  setLoading(true);
  pump();
  statT = setInterval(refreshStatus, 6000);
  clockT = setInterval(tick, 1000);
})();
