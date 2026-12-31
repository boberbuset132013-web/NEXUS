(function () {
  'use strict';
  if (window.__NX_BROWSER__) return;
  window.__NX_BROWSER__ = true;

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
  var ENGINES = { ddg: 'https://duckduckgo.com/?q=', google: 'https://www.google.com/search?q=' };
  var LS_KEY = 'nx_ui_prefs';

  var prefs = { theme: 'midnight', accent: '', radius: 12, density: 100, quality: 45, fps: 6, fit: 'contain', glow: 60, grid: false, engine: 'ddg', proxy: '' };
  try {
    var saved = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    Object.keys(prefs).forEach(function (k) { if (saved[k] !== undefined) prefs[k] = saved[k]; });
  } catch (e) {}
  if (!THEMES[prefs.theme]) prefs.theme = 'midnight';
  if (!ENGINES[prefs.engine]) prefs.engine = 'ddg';
  prefs.fps = Math.max(3, Math.min(18, +prefs.fps || 6));
  prefs.quality = Math.max(30, Math.min(90, +prefs.quality || 45));
  function savePrefs() { try { localStorage.setItem(LS_KEY, JSON.stringify(prefs)); } catch (e) {} }

  var qs = new URLSearchParams(location.search);
  var sid = qs.get('sid') || '';
  var token = qs.get('token') || '';
  if (!token) { try { if (sessionStorage.getItem('nx_sid') === sid) token = sessionStorage.getItem('nx_tok') || ''; } catch (e) {} }
  if (sid && token) { try { sessionStorage.setItem('nx_sid', sid); sessionStorage.setItem('nx_tok', token); } catch (e) {} }

  var style = document.createElement('style');
  document.head.appendChild(style);
  function paint() {
    var t = THEMES[prefs.theme] || THEMES.midnight;
    var a = prefs.accent || t.accent;
    var d = prefs.density / 100;
    var pad = Math.round(12 * d), gap = Math.round(10 * d), fs = Math.max(11, Math.round(13 * d));
    style.textContent =
      ':root{--nx-bg:' + t.bg + ';--nx-sf:' + t.surface + ';--nx-ln:' + t.line + ';--nx-tx:' + t.text + ';--nx-dm:' + t.dim +
      ';--nx-ac:' + a + ';--nx-a2:' + t.accent2 + ';--nx-r:' + prefs.radius + 'px;--nx-pad:' + pad + 'px;--nx-gap:' + gap + 'px;--nx-fs:' + fs + 'px}' +
      'html,body{background:var(--nx-bg)!important;color:var(--nx-tx)!important}' +
      '*{scrollbar-width:thin;scrollbar-color:var(--nx-ac) var(--nx-bg)}' +
      '*::-webkit-scrollbar{width:10px;height:10px}*::-webkit-scrollbar-track{background:var(--nx-bg)}' +
      '*::-webkit-scrollbar-thumb{background:linear-gradient(var(--nx-ac),var(--nx-a2));border-radius:99px;border:2px solid var(--nx-bg)}' +
      '#nx-shell{display:flex;flex-direction:column;height:100vh;height:100dvh;overflow:hidden}' +
      '#nx-bar{flex:0 0 auto;display:flex;align-items:center;gap:var(--nx-gap);padding:var(--nx-pad);background:linear-gradient(135deg,var(--nx-sf),var(--nx-bg));border-bottom:1px solid var(--nx-ln);flex-wrap:wrap}' +
      '#nx-main{flex:1 1 auto;display:flex;min-height:0}' +
      '#nx-stage{flex:1 1 auto;position:relative;min-width:0;display:flex;align-items:center;justify-content:center;background:radial-gradient(120% 120% at 50% 0%,var(--nx-sf),var(--nx-bg));overflow:hidden}' +
      (prefs.grid ? '#nx-stage:before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.16;background-image:linear-gradient(var(--nx-ln) 1px,transparent 1px),linear-gradient(90deg,var(--nx-ln) 1px,transparent 1px);background-size:40px 40px}' : '') +
      '#browser-screen{max-width:100%;max-height:100%;width:auto;height:auto;display:block;border-radius:var(--nx-r);object-fit:' + prefs.fit + ';box-shadow:0 0 ' + prefs.glow + 'px ' + Math.round(prefs.glow / 3) + 'px ' + a + '55,0 18px 50px rgba(0,0,0,.6);outline:none;touch-action:none;background:#000}' +
      '#nx-panel{flex:0 0 320px;max-width:44vw;border-left:1px solid var(--nx-ln);background:var(--nx-sf);overflow-y:auto;padding:var(--nx-pad);display:flex;flex-direction:column;gap:var(--nx-gap)}' +
      '#nx-panel.hide{display:none}' +
      '.nx-grp{border:1px solid var(--nx-ln);border-radius:var(--nx-r);padding:var(--nx-pad);background:linear-gradient(160deg,var(--nx-sf),var(--nx-bg))}' +
      '.nx-grp>h4{margin:0 0 8px;font:700 11px/1.2 inherit;letter-spacing:.1em;text-transform:uppercase;color:var(--nx-ac)}' +
      '.nx-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:7px 0;font-size:var(--nx-fs)}' +
      '.nx-row label{color:var(--nx-dm);flex:1 1 auto;min-width:0}' +
      '.nx-row output{color:var(--nx-tx);font-variant-numeric:tabular-nums;font-weight:700;min-width:44px;text-align:right}' +
      '.nx-ctl{width:100%;accent-color:var(--nx-ac);background:transparent}' +
      'select.nx-ctl,input[type=text].nx-ctl{padding:7px 9px;border-radius:calc(var(--nx-r) - 3px);border:1px solid var(--nx-ln);background:var(--nx-bg);color:var(--nx-tx);font-size:var(--nx-fs)}' +
      'input[type=color].nx-ctl{height:32px;padding:2px;border:1px solid var(--nx-ln);border-radius:8px;background:var(--nx-bg)}' +
      '.nx-btn{padding:8px 13px;border-radius:calc(var(--nx-r) - 2px);border:1px solid var(--nx-ln);background:var(--nx-bg);color:var(--nx-tx);font:600 var(--nx-fs)/1 inherit;cursor:pointer;transition:.16s;white-space:nowrap}' +
      '.nx-btn:hover:not(:disabled){border-color:var(--nx-ac);color:#fff;transform:translateY(-1px)}' +
      '.nx-btn:disabled{opacity:.42;cursor:not-allowed}' +
      '.nx-btn.pri{background:linear-gradient(135deg,var(--nx-ac),var(--nx-a2));border-color:transparent;color:#fff}' +
      '.nx-btn.dgr:hover:not(:disabled){border-color:#f85149;color:#fff;background:#2a1214}' +
      '.nx-lock{font-size:10px;padding:2px 7px;border-radius:99px;background:#2a2210;color:#e3b341;border:1px solid #4a3a12;margin-left:6px}' +
      '.nx-free{font-size:10px;padding:2px 7px;border-radius:99px;background:#0d2418;color:#3ddc84;border:1px solid #1c4a30;margin-left:6px}' +
      '#nx-timer{display:flex;align-items:center;gap:9px;padding:7px 13px;border-radius:99px;border:1px solid var(--nx-ln);background:var(--nx-bg);font:700 13px/1 ui-monospace,Menlo,monospace;color:var(--nx-tx)}' +
      '#nx-timer.warn{border-color:#e3b341;color:#e3b341;animation:nxp 1.6s infinite}' +
      '#nx-timer.crit{border-color:#f85149;color:#f85149;animation:nxp .8s infinite}' +
      '@keyframes nxp{50%{opacity:.55}}' +
      '#nx-ring{width:22px;height:22px;flex:0 0 auto;transform:rotate(-90deg)}' +
      '#nx-ring circle{fill:none;stroke-width:3}#nx-ring .bgc{stroke:var(--nx-ln)}#nx-ring .fgc{stroke:var(--nx-ac);stroke-linecap:round;transition:stroke-dashoffset .9s linear}' +
      '#nx-addr{flex:1 1 220px;min-width:120px;display:flex;gap:6px}' +
      '#address{flex:1 1 auto;min-width:0;padding:9px 13px;border-radius:99px;border:1px solid var(--nx-ln);background:var(--nx-bg);color:var(--nx-tx);font-size:var(--nx-fs)}' +
      '#address:focus{outline:none;border-color:var(--nx-ac);box-shadow:0 0 0 3px ' + a + '33}' +
      '#nx-engine{flex:0 0 auto;width:auto;padding:8px 9px;border-radius:99px;border:1px solid var(--nx-ln);background:var(--nx-bg);color:var(--nx-tx);font:600 var(--nx-fs)/1 inherit;cursor:pointer}' +
      '#nx-node{font-size:11px;color:var(--nx-dm);padding:5px 10px;border:1px solid var(--nx-ln);border-radius:99px}' +
      '#nx-live{display:inline-flex;align-items:center;gap:6px;font:600 10px/1 ui-monospace,monospace;color:var(--nx-dm);padding:5px 10px;border:1px solid var(--nx-ln);border-radius:99px}' +
      '#nx-live i{width:7px;height:7px;border-radius:50%;background:#3ddc84;box-shadow:0 0 8px #3ddc84;display:block}' +
      '#nx-ov{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;background:linear-gradient(160deg,' + t.bg + 'f2,' + t.surface + 'f7);backdrop-filter:blur(8px);z-index:5}' +
      '#nx-ov.off{display:none}#nx-ov .card{max-width:440px}#nx-ov h3{margin:0 0 8px;font-size:20px;color:var(--nx-tx)}#nx-ov p{margin:0 0 16px;color:var(--nx-dm);font-size:14px;line-height:1.6}' +
      '#nx-spin{width:38px;height:38px;margin:0 auto 16px;border-radius:50%;border:3px solid var(--nx-ln);border-top-color:var(--nx-ac);animation:nxs 1s linear infinite}' +
      '@keyframes nxs{to{transform:rotate(360deg)}}' +
      '#nx-toast{position:fixed;left:50%;bottom:76px;transform:translateX(-50%) translateY(20px);z-index:99;padding:11px 18px;border-radius:99px;border:1px solid var(--nx-ln);background:var(--nx-sf);color:var(--nx-tx);font:600 13px/1 inherit;opacity:0;pointer-events:none;transition:.25s;box-shadow:0 12px 34px rgba(0,0,0,.5)}' +
      '#nx-toast.on{opacity:1;transform:translateX(-50%) translateY(0)}' +
      '@media(max-width:860px){#nx-panel{position:absolute;right:0;top:0;bottom:0;z-index:8;max-width:88vw;flex-basis:300px;box-shadow:-18px 0 50px rgba(0,0,0,.6)}#nx-main{position:relative}}';
  }
  paint();

  function ensureShell() {
    var canvas = document.getElementById('browser-screen');
    if (!canvas) { canvas = document.createElement('canvas'); canvas.id = 'browser-screen'; canvas.width = 1280; canvas.height = 800; }
    canvas.tabIndex = 0;
    if (document.getElementById('nx-shell')) return canvas;
    Array.prototype.slice.call(document.body.children).forEach(function (n) {
      if (n.tagName === 'SCRIPT' || n.tagName === 'STYLE' || n.id === 'nx-info-btn' || n.id === 'nx-info-sc') return;
      n.style.display = 'none';
    });
    var shell = document.createElement('div');
    shell.id = 'nx-shell';
    shell.innerHTML =
      '<div id="nx-bar">' +
        '<button class="nx-btn" id="nav-back" title="Назад">←</button>' +
        '<button class="nx-btn" id="nav-forward" title="Вперёд">→</button>' +
        '<button class="nx-btn" id="nav-reload" title="Обновить">⟳</button>' +
        '<button class="nx-btn" id="nav-home" title="Стартовая страница NEXUS">⌂</button>' +
        '<form id="address-form"><div id="nx-addr">' +
          '<select id="nx-engine" title="Поисковый движок"><option value="ddg">DuckDuckGo</option><option value="google">Google</option></select>' +
          '<input id="address" type="text" placeholder="Запрос или адрес сайта" autocomplete="off" spellcheck="false">' +
          '<button class="nx-btn pri" type="submit">Перейти</button></div></form>' +
        '<div id="nx-timer"><svg id="nx-ring" viewBox="0 0 24 24"><circle class="bgc" cx="12" cy="12" r="10"></circle><circle class="fgc" cx="12" cy="12" r="10" stroke-dasharray="62.83" stroke-dashoffset="0"></circle></svg><span id="nx-clock">--:--</span></div>' +
        '<span id="nx-live"><i></i>поток</span>' +
        '<span id="nx-node">сервер…</span>' +
        '<button class="nx-btn" id="nx-toggle">Настройки</button>' +
        '<button class="nx-btn dgr" id="btn-end">Завершить</button>' +
      '</div>' +
      '<div id="nx-main"><div id="nx-stage">' +
        '<div id="nx-ov"><div class="card"><div id="nx-spin"></div><h3 id="ov-title">Подключаюсь к сессии</h3><p id="ov-text">Запускаю Chromium и получаю первый кадр потока.</p><button class="nx-btn pri" id="nx-ov-btn" style="display:none">Создать новую сессию</button></div></div>' +
      '</div><aside id="nx-panel"></aside></div>';
    document.body.appendChild(shell);
    document.getElementById('nx-stage').insertBefore(canvas, document.getElementById('nx-ov'));
    var toast = document.createElement('div');
    toast.id = 'nx-toast';
    document.body.appendChild(toast);
    return canvas;
  }
  var canvas = ensureShell();
  var ctx = canvas.getContext('2d', { alpha: false });
  var $ = function (id) { return document.getElementById(id); };

  var toastT = 0;
  function toast(m) { var el = $('nx-toast'); if (!el) return; el.textContent = m; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { el.classList.remove('on'); }, 2400); }
  function overlay(t, x, btn, spin) { $('ov-title').textContent = t; $('ov-text').textContent = x; $('nx-spin').style.display = spin === false ? 'none' : 'block'; $('nx-ov-btn').style.display = btn ? 'inline-block' : 'none'; $('nx-ov').classList.remove('off'); }
  function hideOverlay() { $('nx-ov').classList.add('off'); }

  if (!/^[a-f0-9]{12}$/.test(sid)) {
    overlay('Ссылка на сессию недействительна', 'Идентификатор сессии отсутствует или повреждён. Создайте новую сессию с главной страницы.', true, false);
    $('nx-ov-btn').onclick = function () { location.assign('/'); };
    return;
  }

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

  var state = { perks: { customization: false, proxy: false, serverChoice: false }, plan: 'free', settings: {}, resolutions: [[1280, 800]], total: 0, node: null, nodes: [], startUrl: '', fpsMin: 3, fpsMax: 12 };

  function buildPanel() {
    var p = $('nx-panel');
    var paid = state.perks.customization;
    var lock = paid ? '' : '<span class="nx-lock">Pro</span>';
    var dis = paid ? '' : ' disabled';
    var fMin = state.fpsMin || 3, fMax = state.fpsMax || 12;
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
        '<div class="nx-row"><label>Режим</label><output>поток кадров</output></div>' +
      '</div>' +
      '<div class="nx-grp"><h4>Тема<span class="nx-free">Free</span></h4>' +
        '<div class="nx-row"><label>Палитра</label></div><select class="nx-ctl" id="c-theme">' + themeOpts + '</select>' +
        '<div class="nx-row"><label>Акцент</label><input type="color" class="nx-ctl" id="c-accent" value="' + (prefs.accent || THEMES[prefs.theme].accent) + '"></div>' +
      '</div>' +
      '<div class="nx-grp"><h4>Оформление' + lock + '</h4>' +
        '<div class="nx-row"><label>Скругление</label><output id="o-radius">' + prefs.radius + 'px</output></div>' +
        '<input type="range" class="nx-ctl" id="c-radius" min="0" max="26" step="1" value="' + prefs.radius + '"' + dis + '>' +
        '<div class="nx-row"><label>Плотность</label><output id="o-density">' + prefs.density + '%</output></div>' +
        '<input type="range" class="nx-ctl" id="c-density" min="80" max="130" step="5" value="' + prefs.density + '"' + dis + '>' +
        '<div class="nx-row"><label>Свечение</label><output id="o-glow">' + prefs.glow + '</output></div>' +
        '<input type="range" class="nx-ctl" id="c-glow" min="0" max="120" step="5" value="' + prefs.glow + '"' + dis + '>' +
        '<div class="nx-row"><label>Сетка на фоне</label><input type="checkbox" id="c-grid"' + (prefs.grid ? ' checked' : '') + dis + '></div>' +
      '</div>' +
      '<div class="nx-grp"><h4>Поток кадров<span class="nx-free">Free</span></h4>' +
        '<div class="nx-row"><label>Качество</label><output id="o-quality">' + prefs.quality + '</output></div>' +
        '<input type="range" class="nx-ctl" id="c-quality" min="30" max="90" step="5" value="' + prefs.quality + '">' +
        '<div class="nx-row"><label>Плавность (до ' + fMax.toFixed(1) + ')</label><output id="o-fps">' + prefs.fps.toFixed(1) + '</output></div>' +
        '<input type="range" class="nx-ctl" id="c-fps" min="' + fMin + '" max="' + fMax + '" step="0.5" value="' + prefs.fps + '">' +
        '<div class="nx-row"><label>Вписывание</label></div>' +
        '<select class="nx-ctl" id="c-fit"><option value="contain"' + (prefs.fit === 'contain' ? ' selected' : '') + '>Целиком</option><option value="cover"' + (prefs.fit === 'cover' ? ' selected' : '') + '>Заполнить</option></select>' +
      '</div>' +
      '<div class="nx-grp"><h4>Браузер' + lock + '</h4>' +
        '<div class="nx-row"><label>Разрешение</label></div><select class="nx-ctl" id="c-res"' + dis + '>' + resOpts + '</select>' +
        '<div class="nx-row"><label>User-Agent</label></div><select class="nx-ctl" id="c-ua"' + dis + '>' + uaOpts + '</select>' +
      '</div>' +
      '<div class="nx-grp"><h4>Прокси' + (state.perks.proxy ? '' : '<span class="nx-lock">Pro</span>') + '</h4>' +
        '<input type="text" class="nx-ctl" id="c-proxy" placeholder="host:port или host:port:логин:пароль" value="' + (prefs.proxy || '').replace(/"/g, '&quot;') + '"' + (state.perks.proxy ? '' : ' disabled') + '>' +
        '<div class="nx-row" style="margin-top:8px"><button class="nx-btn pri" id="c-proxy-apply"' + (state.perks.proxy ? '' : ' disabled') + '>Применить</button><button class="nx-btn" id="c-proxy-off"' + (state.perks.proxy ? '' : ' disabled') + '>Без прокси</button></div>' +
        '<div class="nx-row"><label>Статус</label><output id="o-proxy">' + (state.settings.proxy ? 'включён' : 'выключен') + '</output></div>' +
      '</div>' +
      '<div class="nx-grp"><h4>Сервер' + (state.perks.serverChoice ? '' : '<span class="nx-lock">Pro</span>') + '</h4>' +
        '<select class="nx-ctl" id="c-node"' + (state.perks.serverChoice ? '' : ' disabled') + '>' + nodeOpts + '</select>' +
        '<div class="nx-row" style="margin-top:8px"><button class="nx-btn pri" id="c-node-go"' + (state.perks.serverChoice ? '' : ' disabled') + '>Переключить</button><button class="nx-btn" id="c-node-refresh">Обновить</button></div>' +
        '<div class="nx-row"><label>Сейчас</label><output id="o-node">' + (state.node ? state.node.label : '—') + '</output></div>' +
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
      prefs.fps = Math.max(state.fpsMin || 3, Math.min(state.fpsMax || 12, +e.target.value));
      $('o-fps').textContent = prefs.fps.toFixed(1); savePrefs();
    });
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
      if (!confirm('Переключить сервер? Текущая сессия будет завершена и её данные уничтожены.')) return;
      overlay('Переключаю сервер', 'Завершаю текущую сессию и запускаю новую на выбранном сервере.', false, true);
      api('', 'DELETE').catch(function () {}).then(function () {
        dead = true; clearInterval(statT); clearInterval(clockT);
        return fetch('/api/session', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-nexus-origin': location.origin }, body: JSON.stringify({ nodeId: id, settings: { width: state.settings.width, height: state.settings.height, quality: prefs.quality, proxy: prefs.proxy, userAgent: state.settings.userAgent } }) });
      }).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'HTTP ' + r.status); return d; }); })
        .then(function (d) { location.assign(d.shellUrl || d.url); })
        .catch(function (e) { dead = false; overlay('Не удалось переключить', e.message, true, false); $('nx-ov-btn').onclick = function () { location.assign('/'); }; });
    });
    on('c-reset', 'click', function () {
      prefs = { theme: 'midnight', accent: '', radius: 12, density: 100, quality: 45, fps: 6, fit: 'contain', glow: 60, grid: false, engine: prefs.engine, proxy: '' };
      savePrefs(); paint(); buildPanel(); applyServerSettings({ quality: 45 }); toast('Настройки сброшены');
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
    on('c-end', 'click', endSession);
  }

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

  var seq = 0, firstFrame = false, drawing = false;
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
        if (!firstFrame) { firstFrame = true; hideOverlay(); canvas.focus(); }
        URL.revokeObjectURL(img.src); done(); res();
      };
      img.onerror = function () { done(); res(); };
      img.src = URL.createObjectURL(blob);
    });
  }
  function setAddr(u) { var a = $('address'); if (a && u && document.activeElement !== a) a.value = u; }
  function pump() {
    if (dead) return;
    if (document.hidden) { setTimeout(pump, 900); return; }
    var t0 = Date.now();
    api('/screenshot?since=' + seq + '&wait=1500').then(function (d) {
      if (d.seq) seq = d.seq;
      if (d.url) setAddr(d.url);
      if (d.image) return draw(d.image);
    }).catch(function (e) {
      if (dead) return;
      return new Promise(function (r) { setTimeout(r, 700); });
    }).then(function () {
      if (dead) return;
      var elapsed = Date.now() - t0;
      var minGap = Math.max(40, Math.round(1000 / prefs.fps));
      setTimeout(pump, Math.max(25, minGap - elapsed));
    });
  }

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
      if (d.fps) { state.fpsMin = d.fps.min || 3; state.fpsMax = d.fps.max || 12; }
      state.total = (d.expiresInSec || 0) + 1;
      endsAt = Date.now() + (d.expiresInSec || 0) * 1000;
      if (d.createdAt) startedAt = d.createdAt;
      if ($('nx-node')) $('nx-node').textContent = state.node ? state.node.label : 'сервер';
      if ($('o-node')) $('o-node').textContent = state.node ? state.node.label : '—';
      if ($('o-proxy')) $('o-proxy').textContent = state.settings.proxy ? 'включён' : 'выключен';
      var fEl = $('c-fps');
      if (fEl) {
        fEl.min = state.fpsMin; fEl.max = state.fpsMax;
        if (+prefs.fps > state.fpsMax) { prefs.fps = state.fpsMax; savePrefs(); }
        if (+prefs.fps < state.fpsMin) { prefs.fps = state.fpsMin; savePrefs(); }
        fEl.value = prefs.fps;
        var lbl = fEl.closest('.nx-grp') && fEl.parentNode.previousElementSibling ? fEl.parentNode.previousElementSibling.querySelector('label') : null;
        if (lbl) lbl.textContent = 'Плавность (до ' + state.fpsMax.toFixed(1) + ')';
      }
      if ($('o-fps')) $('o-fps').textContent = (+prefs.fps).toFixed(1);
      tick();
    }).catch(function (e) { if (e.message !== 'ended' && !firstFrame) overlay('Сервер недоступен', e.message, true, false); });
  }
  function loadNodes() {
    fetch('/api/nodes', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json(); })
      .then(function (d) { state.nodes = d.nodes || []; buildPanel(); }).catch(function () {});
  }

  function send(action) { if (dead) return; api('/input', 'POST', action).catch(function () {}); }
  function coords(e) { var r = canvas.getBoundingClientRect(); return { x: Math.round((e.clientX - r.left) * canvas.width / r.width), y: Math.round((e.clientY - r.top) * canvas.height / r.height) }; }
  canvas.addEventListener('pointerdown', function (e) { canvas.focus(); var p = coords(e); send({ action: 'click', x: p.x, y: p.y, button: e.button === 2 ? 'right' : 'left' }); e.preventDefault(); });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  canvas.addEventListener('wheel', function (e) { send({ action: 'wheel', delta_x: e.deltaX, delta_y: e.deltaY }); e.preventDefault(); }, { passive: false });
  canvas.addEventListener('keydown', function (e) {
    if (e.ctrlKey && e.key.toLowerCase() === 'l') { e.preventDefault(); $('address').focus(); $('address').select(); return; }
    if (e.ctrlKey && e.key.toLowerCase() === 'h') { e.preventDefault(); goHome(); return; }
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
      send({ action: 'navigate', url: ENGINES[prefs.engine] + encodeURIComponent(v) });
    }
    canvas.focus();
  });
  $('nx-engine').value = prefs.engine;
  $('nx-engine').addEventListener('change', function (e) { prefs.engine = e.target.value; savePrefs(); toast('Поиск через ' + (prefs.engine === 'google' ? 'Google' : 'DuckDuckGo')); });
  $('nav-back').onclick = function () { send({ action: 'key', key: 'Backspace', alt: true }); };
  $('nav-forward').onclick = function () { send({ action: 'key', key: 'ArrowRight', alt: true }); };
  $('nav-reload').onclick = function () { send({ action: 'key', key: 'F5' }); };
  $('nav-home').onclick = goHome;
  $('nx-toggle').onclick = function () { $('nx-panel').classList.toggle('hide'); };

  function endSession() {
    if (!confirm('Завершить сессию? Все её данные будут уничтожены без возможности восстановления.')) return;
    overlay('Уничтожаю данные', 'Закрываю браузер и стираю всё содержимое сессии.', false, true);
    api('', 'DELETE').then(function () { kill('Сессия закрыта по вашему запросу.'); }).catch(function () { kill('Сессия закрыта.'); });
  }
  $('btn-end').onclick = endSession;

  document.addEventListener('visibilitychange', function () { if (!document.hidden && !dead) refreshStatus(); });
  window.addEventListener('beforeunload', function () { clearInterval(statT); clearInterval(clockT); });

  if (window.innerWidth <= 860) $('nx-panel').classList.add('hide');
  buildPanel();
  refreshStatus();
  loadNodes();
  pump();
  statT = setInterval(refreshStatus, 6000);
  clockT = setInterval(tick, 1000);
})();
