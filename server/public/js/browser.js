(function () {
  'use strict';
  if (window.__NB2__) return;
  window.__NB2__ = true;

  /* ================= КОНСТАНТЫ ================= */
  var THEMES = {
    midnight: { bg:'#070b11', sf:'#0e1621', ln:'#1e2b3a', tx:'#e4edf7', dm:'#8fa0b3', ac:'#4f7cff', ac2:'#a855f7' },
    aurora:   { bg:'#04100f', sf:'#0a1c1b', ln:'#17322f', tx:'#dff5ef', dm:'#84a8a1', ac:'#2ee6a8', ac2:'#22d3ee' },
    ember:    { bg:'#120806', sf:'#1d100c', ln:'#3a201a', tx:'#fbe9e2', dm:'#b39287', ac:'#ff6b35', ac2:'#ffb020' },
    slate:    { bg:'#101216', sf:'#181b21', ln:'#2a2f38', tx:'#eceef2', dm:'#9aa2ae', ac:'#7aa2f7', ac2:'#c084fc' },
    contrast: { bg:'#000000', sf:'#0b0b0b', ln:'#3a3a3a', tx:'#ffffff', dm:'#c8c8c8', ac:'#ffd400', ac2:'#00e5ff' }
  };
  var UA_LIST = {
    '': 'По умолчанию (Chromium)',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36': 'Chrome · Windows',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36': 'Chrome · macOS',
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36': 'Chrome · Android',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1': 'Safari · iPhone'
  };
  var ENGINES = {
    google: { label:'G', name:'Google', url:'https://www.google.com/search?q=', color:'#4285f4' },
    ddg:    { label:'D', name:'DuckDuckGo', url:'https://duckduckgo.com/?q=', color:'#de5833' }
  };
  var LS = 'nx_ui_prefs', LSH = 'nb_hist_v2';
  var RM = false;
  try { RM = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  var NOW = (window.performance && performance.now) ? function(){ return performance.now(); } : function(){ return Date.now(); };

  var prefs = { theme:'midnight', accent:'', radius:12, density:100, quality:55, fps:15, fit:'contain', glow:50, grid:false, engine:'google', proxy:'', panelOpen:null };
  try {
    var sv = JSON.parse(localStorage.getItem(LS) || '{}');
    Object.keys(prefs).forEach(function(k){ if (sv[k] !== undefined) prefs[k] = sv[k]; });
  } catch (e) {}
  if (!THEMES[prefs.theme]) prefs.theme = 'midnight';
  if (!ENGINES[prefs.engine]) prefs.engine = 'google';
  prefs.quality = clamp(+prefs.quality || 55, 30, 90);
  prefs.fps = clamp(+prefs.fps || 15, 10, 30);
  function savePrefs(){ try { localStorage.setItem(LS, JSON.stringify(prefs)); } catch (e) {} }

  function clamp(v,a,b){ v=+v; if(!isFinite(v)) v=a; return Math.max(a,Math.min(b,v)); }
  function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function hexA(hex,a){
    var h=String(hex||'').replace('#','');
    if(h.length===3) h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    if(!/^[0-9a-f]{6}$/i.test(h)) return 'rgba(79,124,255,'+a+')';
    var n=parseInt(h,16);
    return 'rgba('+((n>>16)&255)+','+((n>>8)&255)+','+(n&255)+','+a+')';
  }
  function fmt(sec){
    sec=Math.max(0,Math.floor(sec));
    var h=Math.floor(sec/3600), m=Math.floor((sec%3600)/60), s=sec%60;
    var p=function(n){ return String(n).padStart(2,'0'); };
    return h>0 ? h+':'+p(m)+':'+p(s) : p(m)+':'+p(s);
  }
  function trunc(s,n){ s=String(s||''); return s.length>n ? s.slice(0,n-1)+'…' : s; }

  var qs = new URLSearchParams(location.search);
  var sid = qs.get('sid') || '';
  var token = qs.get('token') || '';
  if (!token) { try { if (sessionStorage.getItem('nx_sid')===sid) token = sessionStorage.getItem('nx_tok')||''; } catch(e){} }
  if (sid && token) { try { sessionStorage.setItem('nx_sid',sid); sessionStorage.setItem('nx_tok',token); } catch(e){} }

  /* ================= СТИЛИ ================= */
  var styleEl = document.createElement('style');
  document.head.appendChild(styleEl);
  function paint(){
    var t = THEMES[prefs.theme] || THEMES.midnight;
    var a = prefs.accent || t.ac;
    var d = prefs.density/100;
    var pad = Math.round(10*d), gap = Math.round(8*d), fs = Math.max(11, Math.round(13*d));
    styleEl.textContent =
':root{--bg:'+t.bg+';--sf:'+t.sf+';--ln:'+t.ln+';--tx:'+t.tx+';--dm:'+t.dm+';--ac:'+a+';--ac2:'+t.ac2+
';--ok:#3ddc84;--warn:#ffb020;--bad:#ff4d5e;--info:#38bdf8;--r:'+prefs.radius+'px;--pad:'+pad+'px;--gap:'+gap+'px;--fs:'+fs+'px;--glow:'+prefs.glow+'px}' +
'html,body{height:100%;margin:0;padding:0;overflow:hidden!important;background:var(--bg)!important;color:var(--tx)!important}' +
'#nb-shell,#nb-shell *{box-sizing:border-box}' +
'#nb-shell{display:flex;flex-direction:column;height:100vh;height:100dvh;overflow:hidden;user-select:none;-webkit-user-select:none;' +
'font:var(--fs)/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:var(--tx)}' +
'#nb-shell ::selection{background:'+hexA(a,.4)+';color:#fff}' +
'#nb-shell *{scrollbar-width:thin;scrollbar-color:var(--ac) var(--bg)}' +
'#nb-shell *::-webkit-scrollbar,#nb-dd::-webkit-scrollbar{width:9px;height:9px}' +
'#nb-shell *::-webkit-scrollbar-track,#nb-dd::-webkit-scrollbar-track{background:var(--bg)}' +
'#nb-shell *::-webkit-scrollbar-thumb,#nb-dd::-webkit-scrollbar-thumb{background:linear-gradient(var(--ac),var(--ac2));border-radius:99px;border:2px solid var(--bg)}' +
'#nb-shell *::-webkit-scrollbar-thumb:hover,#nb-dd::-webkit-scrollbar-thumb:hover{background:var(--ac)}' +

/* entrance */
'#nb-tabs{animation:nbIn .45s cubic-bezier(.2,.8,.3,1) both}' +
'#nb-bar{animation:nbIn .45s .06s cubic-bezier(.2,.8,.3,1) both}' +
'#nb-main{animation:nbIn .5s .12s cubic-bezier(.2,.8,.3,1) both}' +
'#nb-status{animation:nbIn .5s .18s cubic-bezier(.2,.8,.3,1) both}' +
'@keyframes nbIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}' +

/* buttons: hover / active / focus / ripple */
'.nb-btn{position:relative;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;gap:7px;' +
'padding:8px 13px;border-radius:calc(var(--r) - 2px);border:1px solid var(--ln);background:var(--sf);color:var(--tx);' +
'font:600 var(--fs)/1 inherit;cursor:pointer;white-space:nowrap;' +
'transition:transform .16s cubic-bezier(.2,.8,.3,1),border-color .16s,box-shadow .2s,background .16s,color .16s}' +
'.nb-btn:hover:not(:disabled){border-color:var(--ac);color:#fff;transform:translateY(-2px);box-shadow:0 8px 22px '+hexA(a,.28)+'}' +
'.nb-btn:active:not(:disabled){transform:translateY(0) scale(.96);box-shadow:0 3px 10px '+hexA(a,.2)+'}' +
'.nb-btn:focus-visible{outline:2px solid var(--ac);outline-offset:2px}' +
'.nb-btn:disabled{cursor:not-allowed;background:var(--bg);border-style:dashed;border-color:var(--ln);color:var(--dm);box-shadow:none;transform:none}' +
'.nb-btn.pri{background:linear-gradient(135deg,var(--ac),var(--ac2));border-color:transparent;color:#fff;box-shadow:0 6px 18px '+hexA(a,.3)+'}' +
'.nb-btn.pri:hover:not(:disabled){box-shadow:0 10px 26px '+hexA(a,.45)+';filter:brightness(1.08)}' +
'.nb-btn.dgr{border-color:#5c2a2e;color:#ffb4ba}' +
'.nb-btn.dgr:hover:not(:disabled){border-color:var(--bad);color:#fff;background:#2a1214;box-shadow:0 8px 22px rgba(255,77,94,.3)}' +
'.nb-btn.on{border-color:var(--ac);color:#fff;background:linear-gradient(135deg,'+hexA(a,.25)+','+hexA(t.ac2,.2)+')}' +
'.nb-ico{width:34px;height:34px;padding:0;font-size:15px;flex:0 0 auto}' +
'.nb-ripple{position:absolute;border-radius:50%;pointer-events:none;background:'+hexA(a,.35)+';transform:scale(0);animation:nbRip .5s ease-out forwards}' +
'@keyframes nbRip{to{transform:scale(2.6);opacity:0}}' +

/* tabs */
'#nb-tabs{flex:0 0 auto;display:flex;align-items:center;gap:6px;padding:8px 10px 0;background:linear-gradient(180deg,var(--sf),var(--bg));border-bottom:1px solid var(--ln)}' +
'.nb-dots{display:flex;gap:5px;margin:0 6px 8px 2px}' +
'.nb-dots i{width:10px;height:10px;border-radius:50%;display:block}' +
'.nb-dots i:nth-child(1){background:#ff5f57}.nb-dots i:nth-child(2){background:#febc2e}.nb-dots i:nth-child(3){background:#28c840}' +
'#nb-tab{display:flex;align-items:center;gap:8px;max-width:280px;min-width:120px;padding:8px 14px;border-radius:calc(var(--r) - 2px) calc(var(--r) - 2px) 0 0;' +
'background:var(--bg);border:1px solid var(--ln);border-bottom:none;font-size:calc(var(--fs) - 1px);position:relative;top:1px;transition:border-color .2s}' +
'#nb-tab:hover{border-color:var(--ac)}' +
'#nb-fav{width:16px;height:16px;border-radius:4px;flex:0 0 auto;background:var(--sf);object-fit:contain}' +
'#nb-tabtitle{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
'#nb-tabspin{width:12px;height:12px;border-radius:50%;border:2px solid var(--ln);border-top-color:var(--ac);display:none;flex:0 0 auto}' +
'#nb-tab.nb-loading #nb-tabspin{display:block;animation:nbSpin .8s linear infinite}' +
'#nb-tab.nb-loading #nb-fav{display:none}' +
'@keyframes nbSpin{to{transform:rotate(360deg)}}' +
'#nb-newtab{width:30px;height:30px;margin-bottom:6px;border-radius:9px;border:1px solid transparent;background:transparent;color:var(--dm);font-size:17px;cursor:pointer;transition:.16s}' +
'#nb-newtab:hover{background:var(--sf);border-color:var(--ac);color:#fff;transform:translateY(-1px)}' +
'.nb-sp{flex:1 1 auto}' +
'#nb-gear{width:32px;height:32px;margin-bottom:6px;border-radius:9px;border:1px solid var(--ln);background:var(--sf);color:var(--dm);cursor:pointer;display:grid;place-items:center;transition:.18s}' +
'#nb-gear:hover,#nb-gear.on{color:#fff;border-color:var(--ac);box-shadow:0 0 14px '+hexA(a,.35)+'}' +
'#nb-gear.on svg{transform:rotate(90deg)}' +
'#nb-gear svg{width:16px;height:16px;transition:transform .3s cubic-bezier(.2,.8,.3,1)}' +

/* toolbar */
'#nb-bar{flex:0 0 auto;display:flex;align-items:center;gap:var(--gap);padding:var(--pad);background:var(--bg);border-bottom:1px solid var(--ln);flex-wrap:wrap}' +
'#nb-addrform{flex:1 1 240px;min-width:170px;display:flex}' +
'#nb-addrwrap{flex:1;display:flex;align-items:center;gap:8px;padding:0 6px 0 12px;height:38px;border-radius:99px;border:1px solid var(--ln);background:var(--sf);transition:border-color .18s,box-shadow .25s}' +
'#nb-addrwrap:hover{border-color:'+hexA(a,.6)+'}' +
'#nb-addrwrap:focus-within{border-color:var(--ac);box-shadow:0 0 0 3px '+hexA(a,.2)+',0 0 18px '+hexA(a,.25)+'}' +
'#nb-lock{display:grid;place-items:center;color:var(--ok);flex:0 0 auto;transition:color .2s}' +
'#nb-lock.bad{color:var(--warn)}' +
'#nb-lock svg{width:13px;height:13px}' +
'#nb-addr{flex:1 1 auto;min-width:0;border:none;outline:none;background:transparent;color:var(--tx);font:500 var(--fs)/1 inherit;user-select:text;-webkit-user-select:text}' +
'#nb-addr::placeholder{color:var(--dm)}' +
'#nb-engine{width:26px;height:26px;flex:0 0 auto;border-radius:8px;border:none;cursor:pointer;font:800 12px/1 inherit;color:#fff;transition:transform .15s,box-shadow .2s}' +
'#nb-engine:hover{transform:scale(1.12) rotate(-4deg);box-shadow:0 4px 12px rgba(0,0,0,.4)}' +
'#nb-engine:active{transform:scale(.94)}' +
'#nb-timer{display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:99px;border:1px solid var(--ln);background:var(--sf);font:700 calc(var(--fs) - 1px)/1 ui-monospace,Menlo,Consolas,monospace;transition:border-color .3s,color .3s}' +
'#nb-timer.warn{border-color:var(--warn);color:var(--warn)}' +
'#nb-timer.crit{border-color:var(--bad);color:var(--bad);animation:nbPulse .8s infinite}' +
'@keyframes nbPulse{50%{opacity:.5}}' +
'#nb-ring{width:20px;height:20px;transform:rotate(-90deg);flex:0 0 auto}' +
'#nb-ring circle{fill:none;stroke-width:3}' +
'#nb-ring .bgc{stroke:var(--ln)}' +
'#nb-ring .fgc{stroke:var(--ac);stroke-linecap:round;transition:stroke-dashoffset .9s linear}' +

/* dropdown */
'#nb-dd{position:absolute;z-index:40;left:0;right:0;top:calc(100% + 6px);max-height:264px;overflow-y:auto;border-radius:calc(var(--r) + 2px);' +
'border:1px solid var(--ln);background:var(--sf);box-shadow:0 18px 44px rgba(0,0,0,.55);display:none}' +
'#nb-dd.on{display:block;animation:nbDd .18s cubic-bezier(.2,.8,.3,1)}' +
'@keyframes nbDd{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}' +
'.nb-ddi{display:flex;align-items:center;gap:10px;padding:9px 12px;cursor:pointer;font-size:calc(var(--fs) - 1px);color:var(--tx);border-left:2px solid transparent}' +
'.nb-ddi img{width:16px;height:16px;border-radius:4px;flex:0 0 auto}' +
'.nb-ddi .t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
'.nb-ddi .s{color:var(--dm);font-size:calc(var(--fs) - 3px);flex:0 0 auto}' +
'.nb-ddi:hover,.nb-ddi.act{background:'+hexA(a,.14)+';border-left-color:var(--ac)}' +
'.nb-ddi .eb{width:18px;height:18px;border-radius:6px;display:grid;place-items:center;font:800 10px/1 inherit;color:#fff;flex:0 0 auto}' +

/* load bar */
'#nb-load{height:2px;flex:0 0 auto;position:relative;overflow:hidden;background:transparent}' +
'#nb-load.on{background:var(--ln)}' +
'#nb-load.on i{position:absolute;top:0;bottom:0;left:-40%;width:40%;background:linear-gradient(90deg,var(--ac),var(--ac2));animation:nbLoad 1.1s ease-in-out infinite}' +
'@keyframes nbLoad{to{left:100%}}' +

/* main / stage */
'#nb-main{flex:1 1 auto;display:flex;min-height:0;position:relative}' +
'#nb-stage{flex:1 1 auto;position:relative;min-width:0;display:flex;align-items:center;justify-content:center;overflow:hidden;' +
'background:radial-gradient(120% 120% at 50% 0%,var(--sf),var(--bg))}' +
(prefs.grid ? '#nb-stage:before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.14;background-image:linear-gradient(var(--ln) 1px,transparent 1px),linear-gradient(90deg,var(--ln) 1px,transparent 1px);background-size:40px 40px}' : '') +
'#nb-screen{display:block;border-radius:var(--r);background:#000;outline:none;touch-action:none;cursor:default;' +
'box-shadow:0 0 var(--glow) calc(var(--glow)/3) '+hexA(a,.33)+',0 18px 50px rgba(0,0,0,.6);transition:box-shadow .3s}' +
'#nb-screen.nb-focus{animation:nbFocus 2.2s ease-in-out infinite}' +
'@keyframes nbFocus{0%,100%{box-shadow:0 0 var(--glow) calc(var(--glow)/3) '+hexA(a,.33)+',0 18px 50px rgba(0,0,0,.6)}' +
'50%{box-shadow:0 0 calc(var(--glow) + 14px) calc(var(--glow)/2) '+hexA(a,.5)+',0 18px 50px rgba(0,0,0,.6)}}' +

/* scroll rail */
'#nb-rail{position:absolute;right:10px;top:50%;transform:translateY(-50%);z-index:6;display:flex;flex-direction:column;gap:6px;' +
'padding:6px;border-radius:99px;border:1px solid var(--ln);background:'+hexA(t.sf,.82)+';box-shadow:0 10px 26px rgba(0,0,0,.4)}' +
'.nb-rbtn{width:34px;height:34px;border-radius:50%;border:1px solid transparent;background:transparent;color:var(--dm);cursor:pointer;' +
'font:700 13px/1 inherit;display:grid;place-items:center;transition:.15s;position:relative;overflow:hidden}' +
'.nb-rbtn:hover{color:#fff;border-color:var(--ac);background:'+hexA(a,.2)+';transform:scale(1.1)}' +
'.nb-rbtn:active{transform:scale(.92);background:'+hexA(a,.35)+'}' +

/* key HUD */
'#nb-hud{position:absolute;left:12px;bottom:12px;z-index:6;display:flex;gap:6px;flex-wrap:wrap;max-width:70%;pointer-events:none}' +
'.nb-key{padding:6px 11px;border-radius:9px;border:1px solid '+hexA(a,.5)+';background:'+hexA(t.sf,.92)+';color:var(--tx);' +
'font:700 12px/1 ui-monospace,Menlo,monospace;box-shadow:0 6px 16px rgba(0,0,0,.4),0 0 12px '+hexA(a,.25)+';' +
'animation:nbKey 1.4s cubic-bezier(.2,.8,.3,1) forwards}' +
'@keyframes nbKey{0%{opacity:0;transform:translateY(10px) scale(.8)}12%{opacity:1;transform:none}75%{opacity:1}100%{opacity:0;transform:translateY(-8px)}}' +

/* panel */
'#nb-panel{flex:0 0 320px;max-width:88vw;background:var(--sf);border-left:1px solid var(--ln);overflow-y:auto;padding:var(--pad);' +
'display:none;flex-direction:column;gap:var(--gap)}' +
'#nb-panel.on{display:flex;animation:nbPanel .28s cubic-bezier(.2,.8,.3,1)}' +
'@keyframes nbPanel{from{opacity:0;transform:translateX(24px)}to{opacity:1;transform:none}}' +
'.nb-grp{border:1px solid var(--ln);border-radius:calc(var(--r) + 2px);padding:var(--pad);background:linear-gradient(160deg,var(--sf),var(--bg));transition:border-color .2s}' +
'.nb-grp:hover{border-color:'+hexA(a,.45)+'}' +
'.nb-grp>h4{margin:0 0 8px;font:700 10.5px/1.2 inherit;letter-spacing:.12em;text-transform:uppercase;color:var(--ac);display:flex;align-items:center;gap:8px}' +
'.nb-grp>h4:after{content:"";flex:1;height:1px;background:linear-gradient(90deg,var(--ln),transparent)}' +
'.nb-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:7px 0;font-size:var(--fs)}' +
'.nb-row label{color:var(--dm);flex:1;min-width:0}' +
'.nb-row output{color:var(--tx);font-variant-numeric:tabular-nums;font-weight:700;min-width:44px;text-align:right}' +
'.nb-ctl{width:100%;accent-color:var(--ac);background:transparent;cursor:pointer}' +
'input[type=range].nb-ctl{height:22px}' +
'input[type=range].nb-ctl::-webkit-slider-thumb{transition:transform .15s}' +
'input[type=range].nb-ctl:hover::-webkit-slider-thumb{transform:scale(1.2)}' +
'select.nb-ctl,input[type=text].nb-ctl{padding:8px 10px;border-radius:calc(var(--r) - 2px);border:1px solid var(--ln);background:var(--bg);color:var(--tx);font-size:var(--fs);transition:border-color .18s,box-shadow .2s}' +
'select.nb-ctl:hover,input[type=text].nb-ctl:hover{border-color:'+hexA(a,.6)+'}' +
'select.nb-ctl:focus,input[type=text].nb-ctl:focus{outline:none;border-color:var(--ac);box-shadow:0 0 0 3px '+hexA(a,.18)+'}' +
'input[type=color].nb-ctl{height:32px;padding:2px;border:1px solid var(--ln);border-radius:9px;background:var(--bg);cursor:pointer}' +
'input[type=checkbox].nb-ctl{width:18px;height:18px;cursor:pointer}' +
'.nb-ctl:disabled{cursor:not-allowed;opacity:.55}' +
'.nb-lock{font-size:9.5px;padding:2px 7px;border-radius:99px;background:#2a2210;color:var(--warn);border:1px solid #4a3a12}' +
'.nb-free{font-size:9.5px;padding:2px 7px;border-radius:99px;background:#0d2418;color:var(--ok);border:1px solid #1c4a30}' +
'.nb-hint{margin-top:6px;font-size:calc(var(--fs) - 3px);color:var(--dm);line-height:1.5}' +

/* keyboard strip */
'#nb-strip{flex:0 0 auto;display:none;align-items:center;gap:8px;padding:8px var(--pad);border-top:1px solid var(--ln);background:linear-gradient(180deg,var(--sf),var(--bg))}' +
'#nb-strip.on{display:flex;animation:nbIn .25s cubic-bezier(.2,.8,.3,1)}' +
'#nb-strip .lbl{font:700 10px/1 ui-monospace,monospace;letter-spacing:.1em;color:var(--ac);text-transform:uppercase;flex:0 0 auto;display:flex;align-items:center;gap:6px}' +
'#nb-strip .lbl i{width:7px;height:7px;border-radius:50%;background:var(--ac);box-shadow:0 0 8px var(--ac);animation:nbPulse 1.4s infinite}' +
'#nb-kbdwrap{flex:1;position:relative;display:flex;align-items:center;height:40px;border-radius:99px;border:1px solid var(--ac);background:var(--bg);padding:0 14px;box-shadow:0 0 0 3px '+hexA(a,.15)+'}' +
'#nb-kbd{flex:1;min-width:0;border:none;outline:none;background:transparent;color:var(--tx);font:500 var(--fs)/1 inherit;user-select:text;-webkit-user-select:text;caret-color:var(--ac)}' +
'#nb-kbd::placeholder{color:var(--dm)}' +
'#nb-kbdwrap:after{content:"";width:2px;height:16px;background:var(--ac);border-radius:2px;animation:nbCaret 1.1s steps(1) infinite;flex:0 0 auto}' +
'@keyframes nbCaret{50%{opacity:0}}' +

/* status */
'#nb-status{flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:6px 12px;border-top:1px solid var(--ln);background:var(--sf);' +
'font:600 calc(var(--fs) - 2px)/1 ui-monospace,Menlo,monospace;color:var(--dm);flex-wrap:wrap}' +
'.nb-chip{display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:99px;border:1px solid var(--ln);background:var(--bg);transition:border-color .2s,color .2s}' +
'.nb-chip:hover{border-color:'+hexA(a,.5)+';color:var(--tx)}' +
'.nb-chip i{width:6px;height:6px;border-radius:50%;background:var(--ok);box-shadow:0 0 7px var(--ok);display:block}' +
'.nb-chip.plan{color:var(--ac);border-color:'+hexA(a,.5)+'}' +
'.nb-chip.good{color:var(--ok)}.nb-chip.mid{color:var(--warn)}.nb-chip.bad{color:var(--bad)}' +
'#nb-status .sp{flex:1}' +
'#nb-status .dim{opacity:.6}' +

/* overlay */
'#nb-ov{position:absolute;inset:0;z-index:8;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;' +
'background:linear-gradient(160deg,'+hexA(t.bg,.96)+','+hexA(t.sf,.98)+')}' +
'#nb-ov.off{display:none}' +
'#nb-ov .card{max-width:460px;animation:nbIn .35s cubic-bezier(.2,.8,.3,1)}' +
'#nb-ov h3{margin:0 0 8px;font-size:20px}' +
'#nb-ov p{margin:0 0 16px;color:var(--dm);font-size:14px;line-height:1.6}' +
'#nb-ovspin{width:38px;height:38px;margin:0 auto 16px;border-radius:50%;border:3px solid var(--ln);border-top-color:var(--ac);animation:nbSpin 1s linear infinite}' +
'#nb-ovbtns{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}' +

/* modal */
'#nb-modal{position:fixed;inset:0;z-index:120;display:none;align-items:center;justify-content:center;background:rgba(3,6,10,.78)}' +
'#nb-modal.on{display:flex;animation:nbFade .2s ease}' +
'@keyframes nbFade{from{opacity:0}to{opacity:1}}' +
'#nb-modal .box{width:min(430px,calc(100vw - 32px));padding:24px;border-radius:calc(var(--r) + 6px);border:1px solid var(--ln);' +
'background:linear-gradient(170deg,var(--sf),var(--bg));box-shadow:0 30px 80px rgba(0,0,0,.65);text-align:center;animation:nbPop .25s cubic-bezier(.2,.8,.3,1)}' +
'@keyframes nbPop{from{opacity:0;transform:scale(.94) translateY(8px)}to{opacity:1;transform:none}}' +
'#nb-modal h3{margin:0 0 8px;font-size:18px;color:var(--tx)}' +
'#nb-modal p{margin:0 0 18px;color:var(--dm);font-size:13.5px;line-height:1.6}' +
'#nb-modal .row{display:flex;gap:10px;justify-content:center}' +

/* toast */
'#nb-toast{position:fixed;left:50%;bottom:64px;transform:translateX(-50%) translateY(20px);z-index:140;padding:11px 18px;border-radius:99px;' +
'border:1px solid var(--ln);background:var(--sf);color:var(--tx);font:600 13px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;' +
'opacity:0;pointer-events:none;transition:.25s cubic-bezier(.2,.8,.3,1);box-shadow:0 12px 34px rgba(0,0,0,.5);display:flex;align-items:center;gap:9px;max-width:calc(100vw - 30px)}' +
'#nb-toast.on{opacity:1;transform:translateX(-50%) translateY(0)}' +
'#nb-toast i{width:8px;height:8px;border-radius:50%;background:var(--ac);box-shadow:0 0 9px var(--ac);flex:0 0 auto}' +

'@media(max-width:1099px){#nb-panel{position:absolute;top:0;right:0;bottom:0;z-index:20;width:320px;box-shadow:-18px 0 50px rgba(0,0,0,.55)}}' +
'@media(max-width:700px){#nb-tab{min-width:80px;max-width:150px}#nb-status .dim{display:none}#nb-rail{right:6px;gap:4px;padding:4px}.nb-rbtn{width:30px;height:30px}' +
'#nb-bar{gap:6px}.nb-ico{width:31px;height:31px}#nb-timer{padding:5px 9px}}' +
'@media(prefers-reduced-motion:reduce){#nb-shell *,#nb-modal *,#nb-toast{animation:none!important;transition:none!important}}';
  }
  paint();

  /* ================= КАРКАС ================= */
  /* прячем легаси-разметку browser.html; наши id с префиксом nb- не пересекаются ни с чем */
  Array.prototype.slice.call(document.body.children).forEach(function (n) {
    var tag = n.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || n.id === 'nx-info-btn' || n.id === 'nx-info-sc') return;
    n.style.display = 'none';
    n.setAttribute('aria-hidden', 'true');
  });

  var shell = document.createElement('div');
  shell.id = 'nb-shell';
  shell.innerHTML =
    '<div id="nb-tabs">' +
      '<span class="nb-dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
      '<div id="nb-tab" title="Текущая вкладка"><img id="nb-fav" alt="" width="16" height="16"><span id="nb-tabtitle">Новая вкладка</span><span id="nb-tabspin"></span></div>' +
      '<button id="nb-newtab" type="button" title="Новая вкладка (Ctrl+H)">+</button>' +
      '<span class="nb-sp"></span>' +
      '<button id="nb-gear" type="button" title="Панель настроек" aria-label="Панель настроек"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33h0a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51h0a1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82v0a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg></button>' +
    '</div>' +
    '<div id="nb-bar">' +
      '<button class="nb-btn nb-ico" id="nb-back" type="button" title="Назад (Alt+←)">←</button>' +
      '<button class="nb-btn nb-ico" id="nb-fwd" type="button" title="Вперёд (Alt+→)">→</button>' +
      '<button class="nb-btn nb-ico" id="nb-reload" type="button" title="Обновить (F5)">⟳</button>' +
      '<button class="nb-btn nb-ico" id="nb-home" type="button" title="Домой (Ctrl+H)">⌂</button>' +
      '<form id="nb-addrform" style="position:relative">' +
        '<div id="nb-addrwrap">' +
          '<span id="nb-lock" title="Соединение защищено"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg></span>' +
          '<input id="nb-addr" type="text" placeholder="Запрос в Google или адрес сайта" autocomplete="off" spellcheck="false" enterkeyhint="go">' +
          '<button type="button" id="nb-engine" title="Сменить поисковый движок">G</button>' +
          '<button class="nb-btn pri" id="nb-go" type="submit">Перейти</button>' +
        '</div>' +
        '<div id="nb-dd" role="listbox"></div>' +
      '</form>' +
      '<div id="nb-timer" title="Оставшееся время сессии"><svg id="nb-ring" viewBox="0 0 24 24"><circle class="bgc" cx="12" cy="12" r="10"></circle><circle class="fgc" cx="12" cy="12" r="10" stroke-dasharray="62.83" stroke-dashoffset="0"></circle></svg><span id="nb-clock">--:--</span></div>' +
      '<button class="nb-btn nb-ico" id="nb-kbdtoggle" type="button" title="Экранная клавиатура — ввод в браузер">⌨</button>' +
      '<button class="nb-btn dgr" id="nb-end" type="button" title="Завершить сессию и уничтожить данные">Завершить</button>' +
    '</div>' +
    '<div id="nb-load"><i></i></div>' +
    '<div id="nb-main">' +
      '<div id="nb-stage">' +
        '<canvas id="nb-screen" width="1280" height="800" tabindex="0" aria-label="Экран удалённого браузера"></canvas>' +
        '<div id="nb-rail" aria-label="Прокрутка">' +
          '<button class="nb-rbtn" data-k="PageUp" type="button" title="Страница вверх">⇞</button>' +
          '<button class="nb-rbtn" data-k="ArrowUp" data-hold="1" type="button" title="Вверх (удерживай)">▲</button>' +
          '<button class="nb-rbtn" data-k="ArrowDown" data-hold="1" type="button" title="Вниз (удерживай)">▼</button>' +
          '<button class="nb-rbtn" data-k="PageDown" type="button" title="Страница вниз">⇟</button>' +
        '</div>' +
        '<div id="nb-hud" aria-hidden="true"></div>' +
        '<div id="nb-ov"><div class="card"><div id="nb-ovspin"></div><h3 id="nb-ovtitle">Подключаюсь к сессии</h3><p id="nb-ovtext">Запускаю Chromium и получаю первый кадр потока.</p>' +
          '<div id="nb-ovbtns" style="display:none"><button class="nb-btn pri" id="nb-ovnew" type="button">Новая сессия</button><button class="nb-btn" id="nb-ovhome" type="button">На главную</button></div>' +
        '</div></div>' +
      '</div>' +
      '<aside id="nb-panel" aria-label="Настройки сессии"></aside>' +
    '</div>' +
    '<div id="nb-strip">' +
      '<span class="lbl"><i></i>Ввод → браузер</span>' +
      '<div id="nb-kbdwrap"><input id="nb-kbd" type="text" placeholder="Печатайте — символы уходят в браузер" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send"></div>' +
      '<button class="nb-btn nb-ico" id="nb-kbdenter" type="button" title="Enter">⏎</button>' +
      '<button class="nb-btn nb-ico" id="nb-kbdbksp" type="button" title="Backspace">⌫</button>' +
      '<button class="nb-btn nb-ico" id="nb-kbdesc" type="button" title="Esc">Esc</button>' +
      '<button class="nb-btn nb-ico" id="nb-kbdclose" type="button" title="Закрыть клавиатуру">✕</button>' +
    '</div>' +
    '<div id="nb-status">' +
      '<span class="nb-chip"><i></i><span id="nb-stnode">узел…</span></span>' +
      '<span class="nb-chip plan" id="nb-stplan">free</span>' +
      '<span class="nb-chip" id="nb-stres">—</span>' +
      '<span class="nb-sp"></span>' +
      '<span class="nb-chip" id="nb-stfocus" title="Куда уходят клавиши">⌨ браузер</span>' +
      '<span class="nb-chip" id="nb-stfps">— fps</span>' +
      '<span class="nb-chip" id="nb-stping">— ms</span>' +
      '<span class="sp"></span>' +
      '<span class="dim">данные сессии уничтожаются при завершении</span>' +
    '</div>';
  document.body.appendChild(shell);

  var toastEl = document.createElement('div');
  toastEl.id = 'nb-toast';
  toastEl.innerHTML = '<i></i><span id="nb-toastt"></span>';
  document.body.appendChild(toastEl);

  var modal = document.createElement('div');
  modal.id = 'nb-modal';
  modal.innerHTML = '<div class="box"><h3 id="nb-mtitle"></h3><p id="nb-mtext"></p><div class="row"><button class="nb-btn dgr" id="nb-myes" type="button"></button><button class="nb-btn" id="nb-mno" type="button">Отмена</button></div></div>';
  document.body.appendChild(modal);

  function $(id){ return document.getElementById(id); }
  var canvas = $('nb-screen');
  var ctx = canvas.getContext('2d', { alpha:false });
  var stage = $('nb-stage');

  /* ================= ХЕЛПЕРЫ UI ================= */
  var toastT = 0;
  function toast(msg){
    var t = $('nb-toastt'); if (!t) return;
    t.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(function(){ toastEl.classList.remove('on'); }, 2400);
  }
  function overlay(title, text, showBtns, spin){
    $('nb-ovtitle').textContent = title;
    $('nb-ovtext').textContent = text;
    $('nb-ovspin').style.display = spin === false ? 'none' : 'block';
    $('nb-ovbtns').style.display = showBtns ? 'flex' : 'none';
    $('nb-ov').classList.remove('off');
  }
  function hideOverlay(){ $('nb-ov').classList.add('off'); }
  var loadT = 0;
  function setLoading(on){
    $('nb-load').classList.toggle('on', !!on);
    $('nb-tab').classList.toggle('nb-loading', !!on);
    clearTimeout(loadT);
    if (on) loadT = setTimeout(function(){ setLoading(false); }, 3500);
  }
  function hudKey(label){
    var hud = $('nb-hud'); if (!hud) return;
    var chip = document.createElement('span');
    chip.className = 'nb-key';
    chip.textContent = label;
    hud.appendChild(chip);
    while (hud.children.length > 6) hud.removeChild(hud.firstChild);
    setTimeout(function(){ if (chip.parentNode) chip.parentNode.removeChild(chip); }, 1450);
  }
  /* ripple + тактильный отклик на всех кнопках */
  document.addEventListener('pointerdown', function (e) {
    var b = e.target.closest && e.target.closest('.nb-btn,.nb-rbtn,#nb-newtab,#nb-gear,#nb-engine');
    if (!b || b.disabled) return;
    if (!RM) {
      var r = b.getBoundingClientRect();
      var rip = document.createElement('span');
      rip.className = 'nb-ripple';
      var sz = Math.max(r.width, r.height);
      rip.style.width = rip.style.height = sz + 'px';
      rip.style.left = (e.clientX - r.left - sz/2) + 'px';
      rip.style.top = (e.clientY - r.top - sz/2) + 'px';
      b.appendChild(rip);
      setTimeout(function(){ if (rip.parentNode) rip.parentNode.removeChild(rip); }, 550);
    }
  }, { passive:true });

  /* модалка подтверждения */
  var mCb = null, mLast = null;
  function confirmBox(title, text, yesLabel, cb){
    $('nb-mtitle').textContent = title;
    $('nb-mtext').textContent = text;
    $('nb-myes').textContent = yesLabel;
    mCb = cb; mLast = document.activeElement;
    modal.classList.add('on');
    $('nb-mno').focus();
  }
  function closeModal(){
    modal.classList.remove('on');
    mCb = null;
    if (mLast && mLast.focus) try { mLast.focus(); } catch(e){}
  }
  $('nb-myes').addEventListener('click', function(){ var cb = mCb; closeModal(); if (cb) cb(); });
  $('nb-mno').addEventListener('click', closeModal);
  modal.addEventListener('click', function(e){ if (e.target === modal) closeModal(); });

  /* ================= СОСТОЯНИЕ ================= */
  var dead = false, switching = false, focusMode = 'browser';
  var state = {
    perks: { customization:false, theme:true, proxy:false, serverChoice:false },
    plan: 'free', settings: {}, resolutions: [[1280,800]],
    total: 0, node: null, nodes: [], startUrl: '',
    fpsMin: 10, fpsMax: 25, idleTimeoutSec: 0
  };
  var endsAt = 0, startedAt = Date.now();
  var lastUrl = '', seq = 0, firstFrame = false;
  var pumpTimer = 0, statT = 0, clockT = 0, fpsT = 0;
  var fails = 0;

  function setFocusMode(m){
    focusMode = m;
    var el = $('nb-stfocus');
    if (el) el.textContent = m === 'address' ? '⌨ адрес' : (m === 'strip' ? '⌨ ввод' : '⌨ браузер');
    canvas.classList.toggle('nb-focus', m === 'browser' && !RM);
  }

  /* ================= API ================= */
  function api(path, method, body, timeoutMs){
    var h = {};
    if (token) h['x-nexus-session-token'] = token;
    h['x-nexus-origin'] = location.origin;
    if (body !== undefined) h['content-type'] = 'application/json';
    var opts = { method: method || 'GET', headers: h, credentials:'same-origin', cache:'no-store' };
    if (body !== undefined) opts.body = JSON.stringify(body);
    var ctrl = null, timer = 0;
    if (window.AbortController) {
      ctrl = new AbortController();
      opts.signal = ctrl.signal;
      timer = setTimeout(function(){ ctrl.abort(); }, timeoutMs || (method && method !== 'GET' ? 15000 : 20000));
    }
    return fetch('/api/session/' + sid + path, opts).then(function (r) {
      return r.json().catch(function(){ return {}; }).then(function (d) {
        clearTimeout(timer);
        if (r.status === 404 || r.status === 410) { kill(d.error || 'Сессия завершена и удалена.'); throw new Error('ended'); }
        if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
        return d;
      });
    }).catch(function (e) {
      clearTimeout(timer);
      if (e && e.name === 'AbortError') throw new Error('timeout');
      throw e;
    });
  }

  function stopLoops(){
    clearTimeout(pumpTimer);
    clearInterval(statT); clearInterval(clockT); clearInterval(fpsT);
  }
  function kill(msg){
    if (dead) return;
    dead = true;
    stopLoops();
    setLoading(false);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    try { sessionStorage.removeItem('nx_sid'); sessionStorage.removeItem('nx_tok'); } catch(e){}
    overlay('Сессия завершена', msg + ' Все данные сессии уничтожены без возможности восстановления.', true, false);
    var e1 = $('nb-end'), e2 = $('nb-c-end');
    if (e1) e1.disabled = true;
    if (e2) e2.disabled = true;
    setFocusMode('address');
  }

  /* ================= ЗАВЕРШЕНИЕ (починено) ================= */
  function doEnd(){
    if (dead) return;
    overlay('Завершаю сессию', 'Закрываю браузер и уничтожаю данные сессии…', false, true);
    var done = function(){ kill('Сессия закрыта по вашему запросу.'); };
    api('', 'DELETE', undefined, 9000).then(done).catch(function(){ done(); });
  }
  function askEnd(){
    if (dead) return;
    confirmBox('Завершить сессию?',
      'Браузер закроется, а все данные сессии — cookie, кеш, история и формы — будут уничтожены без возможности восстановления.',
      'Да, завершить', doEnd);
  }
  $('nb-end').addEventListener('click', askEnd);

  function newSession(nodeId){
    overlay('Создаю новую сессию', 'Ищу свободный узел и запускаю Chromium…', false, true);
    var settings = {
      width: state.settings.width || 1280, height: state.settings.height || 800,
      quality: prefs.quality, fps: prefs.fps
    };
    if (state.perks.proxy && prefs.proxy) settings.proxy = prefs.proxy;
    if (state.perks.customization && state.settings.userAgent) settings.userAgent = state.settings.userAgent;
    var payload = { settings: settings };
    if (nodeId) payload.nodeId = nodeId;
    fetch('/api/session', {
      method:'POST', credentials:'same-origin',
      headers:{ 'content-type':'application/json', 'x-nexus-origin':location.origin },
      body: JSON.stringify(payload)
    }).then(function(r){ return r.json().then(function(d){ if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status)); return d; }); })
      .then(function(d){ location.assign(d.shellUrl || d.url); })
      .catch(function(e){
        overlay('Не удалось создать сессию', e.message || 'Попробуйте ещё раз.', true, false);
      });
  }
  $('nb-ovnew').addEventListener('click', function(){ newSession(); });
  $('nb-ovhome').addEventListener('click', function(){ location.assign('/'); });

  function switchNode(id){
    switching = true;
    overlay('Переключаю сервер', 'Завершаю текущую сессию и запускаю новую на выбранном узле…', false, true);
    api('', 'DELETE', undefined, 9000).catch(function(){}).then(function(){
      return fetch('/api/session', {
        method:'POST', credentials:'same-origin',
        headers:{ 'content-type':'application/json', 'x-nexus-origin':location.origin },
        body: JSON.stringify({ nodeId:id, settings:{ width:state.settings.width, height:state.settings.height, quality:prefs.quality, fps:prefs.fps, proxy:prefs.proxy || undefined, userAgent:state.settings.userAgent || undefined } })
      });
    }).then(function(r){ return r.json().then(function(d){ if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status)); return d; }); })
      .then(function(d){ location.assign(d.shellUrl || d.url); })
      .catch(function(e){
        switching = false;
        hideOverlay();
        toast('Не удалось переключить: ' + e.message);
      });
  }

  /* ================= РАЗМЕР КАДРА ================= */
  function fitCanvas(){
    var sw = stage.clientWidth, sh = stage.clientHeight;
    if (!sw || !sh || !canvas.width || !canvas.height) return;
    var pad = 16;
    var scale = Math.min((sw - pad) / canvas.width, (sh - pad) / canvas.height);
    if (prefs.fit === 'cover') scale = Math.max((sw - pad) / canvas.width, (sh - pad) / canvas.height);
    scale = Math.max(0.05, scale);
    canvas.style.width = Math.round(canvas.width * scale) + 'px';
    canvas.style.height = Math.round(canvas.height * scale) + 'px';
  }
  if (window.ResizeObserver) new ResizeObserver(fitCanvas).observe(stage);
  window.addEventListener('resize', fitCanvas);

  /* ================= ПОТОК КАДРОВ ================= */
  var drawing = false, pendingFrame = null;
  var fpsFrames = 0, fpsLast = NOW();
  function b64Blob(b64){
    var bin = atob(b64), n = bin.length, arr = new Uint8Array(n);
    for (var i = 0; i < n; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type:'image/jpeg' });
  }
  function draw(b64){
    if (drawing) { pendingFrame = b64; return Promise.resolve(); }
    drawing = true;
    var blob = b64Blob(b64);
    var finish = function(){
      drawing = false;
      if (pendingFrame) { var p = pendingFrame; pendingFrame = null; draw(p); }
    };
    if (window.createImageBitmap) {
      return createImageBitmap(blob).then(function (bmp) {
        var resize = canvas.width !== bmp.width || canvas.height !== bmp.height;
        if (resize) { canvas.width = bmp.width; canvas.height = bmp.height; }
        ctx.drawImage(bmp, 0, 0);
        bmp.close();
        fpsFrames++;
        if (resize) fitCanvas();
        if (!firstFrame) { firstFrame = true; hideOverlay(); }
        finish();
      }).catch(finish);
    }
    return new Promise(function (res) {
      var img = new Image();
      var url = URL.createObjectURL(blob);
      img.onload = function () {
        var resize = canvas.width !== img.naturalWidth || canvas.height !== img.naturalHeight;
        if (resize) { canvas.width = img.naturalWidth; canvas.height = img.naturalHeight; }
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        fpsFrames++;
        if (resize) fitCanvas();
        if (!firstFrame) { firstFrame = true; hideOverlay(); }
        finish(); res();
      };
      img.onerror = function(){ URL.revokeObjectURL(url); finish(); res(); };
      img.src = url;
    });
  }
  function pump(){
    if (dead || switching) return;
    if (document.hidden) { pumpTimer = setTimeout(pump, 900); return; }
    var t0 = NOW();
    api('/screenshot?since=' + seq + '&wait=1200', 'GET', undefined, 15000).then(function (d) {
      fails = 0;
      if (!firstFrame && d.image) { /* первый кадр придёт через draw */ }
      if (d.seq) seq = d.seq;
      if (d.url) updateUrl(d.url);
      setLoading(false);
      if (d.image) return draw(d.image);
    }).catch(function (e) {
      if (dead || e.message === 'ended') return;
      fails++;
      setLoading(false);
      if (fails === 4) overlay('Переподключаюсь…', 'Связь с узлом прервалась. Пробую снова автоматически.', false, true);
      if (fails >= 4) return new Promise(function(r){ setTimeout(r, Math.min(3000, 400 * fails)); });
    }).then(function () {
      if (dead || switching) return;
      if (fails === 0 && firstFrame) hideOverlay();
      var gap = Math.max(16, Math.round(1000 / prefs.fps) - (NOW() - t0));
      pumpTimer = setTimeout(pump, gap);
    });
  }
  fpsT = setInterval(function () {
    var now = NOW(), dt = (now - fpsLast) / 1000;
    if (dt >= 0.9) {
      var v = fpsFrames / dt;
      var el = $('nb-stfps');
      if (el) {
        el.textContent = v.toFixed(1) + ' fps';
        el.className = 'nb-chip ' + (v >= prefs.fps * 0.6 ? 'good' : v > 0.5 ? 'mid' : '');
      }
      fpsFrames = 0; fpsLast = now;
    }
  }, 1000);

  /* ================= URL / ЗАГОЛОВОК / ИСТОРИЯ ================= */
  function histLoad(){ try { return JSON.parse(localStorage.getItem(LSH) || '[]'); } catch(e){ return []; } }
  function histPush(url){
    try {
      if (!/^https?:\/\//i.test(url)) return;
      if (url.indexOf(location.origin) === 0) return;
      var h = histLoad().filter(function(x){ return x.url !== url; });
      h.unshift({ url:url, ts:Date.now() });
      localStorage.setItem(LSH, JSON.stringify(h.slice(0, 30)));
    } catch(e){}
  }
  function updateUrl(url){
    if (!url || url === lastUrl) return;
    lastUrl = url;
    var addr = $('nb-addr');
    if (addr && document.activeElement !== addr) addr.value = url;
    var isHttps = url.indexOf('https://') === 0;
    var lock = $('nb-lock');
    lock.classList.toggle('bad', !isHttps);
    lock.title = isHttps ? 'Соединение защищено (HTTPS)' : 'Соединение без шифрования (HTTP)';
    var title = 'Новая вкладка', fav = '';
    var isStart = state.startUrl && url.indexOf(state.startUrl) === 0;
    if (!isStart) {
      try {
        var host = new URL(url).hostname.replace(/^www\./, '');
        title = host;
        fav = 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&sz=32';
      } catch(e){}
      histPush(url);
    } else {
      title = 'Новая вкладка · NEXUS';
    }
    $('nb-tabtitle').textContent = title;
    var fi = $('nb-fav');
    if (fav) { fi.style.display = ''; fi.src = fav; }
    else { fi.style.display = 'none'; }
  }

  /* ================= АДРЕСНАЯ СТРОКА + ВЫПАДАШКА ================= */
  var ddEl = $('nb-dd'), ddItems = [], ddActive = -1;
  function ddClose(){ ddEl.classList.remove('on'); ddItems = []; ddActive = -1; }
  function ddRender(){
    var q = $('nb-addr').value.trim();
    var eng = ENGINES[prefs.engine];
    var rows = [];
    if (q) rows.push({ type:'search', q:q });
    var hist = histLoad();
    var ql = q.toLowerCase();
    var matches = hist.filter(function(x){
      if (!q) return true;
      return x.url.toLowerCase().indexOf(ql) !== -1;
    }).slice(0, 6);
    matches.forEach(function(x){ rows.push({ type:'url', url:x.url }); });
    if (!rows.length) { ddClose(); return; }
    ddItems = rows; ddActive = -1;
    ddEl.innerHTML = rows.map(function (r, i) {
      if (r.type === 'search') {
        return '<div class="nb-ddi" data-i="' + i + '"><span class="eb" style="background:' + eng.color + '">' + eng.label + '</span>' +
          '<span class="t">Искать в ' + eng.name + ': <b>' + esc(trunc(r.q, 46)) + '</b></span><span class="s">Enter</span></div>';
      }
      var host = '';
      try { host = new URL(r.url).hostname.replace(/^www\./, ''); } catch(e){}
      return '<div class="nb-ddi" data-i="' + i + '"><img src="https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&sz=32" alt="">' +
        '<span class="t">' + esc(trunc(r.url.replace(/^https?:\/\//, ''), 52)) + '</span><span class="s">' + esc(host) + '</span></div>';
    }).join('');
    ddEl.classList.add('on');
  }
  function ddGo(i){
    var r = ddItems[i];
    if (!r) return;
    ddClose();
    if (r.type === 'search') navigate(ENGINES[prefs.engine].url + encodeURIComponent(r.q));
    else navigate(r.url);
  }
  ddEl.addEventListener('pointerdown', function (e) {
    var it = e.target.closest('.nb-ddi');
    if (it) { e.preventDefault(); ddGo(+it.dataset.i); }
  });
  function ddMark(){
    Array.prototype.slice.call(ddEl.children).forEach(function (c, i) {
      c.classList.toggle('act', i === ddActive);
      if (i === ddActive) c.scrollIntoView({ block:'nearest' });
    });
  }
  $('nb-addr').addEventListener('focus', function () {
    setFocusMode('address');
    this.select();
    ddRender();
  });
  $('nb-addr').addEventListener('input', ddRender);
  $('nb-addr').addEventListener('blur', function () { setTimeout(ddClose, 150); });
  $('nb-addr').addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown' && ddItems.length) { e.preventDefault(); ddActive = (ddActive + 1) % ddItems.length; ddMark(); }
    else if (e.key === 'ArrowUp' && ddItems.length) { e.preventDefault(); ddActive = (ddActive - 1 + ddItems.length) % ddItems.length; ddMark(); }
    else if (e.key === 'Escape') { ddClose(); this.blur(); setFocusMode('browser'); canvas.focus(); }
    else if (e.key === 'Enter' && ddActive >= 0) { e.preventDefault(); ddGo(ddActive); }
  });
  $('nb-addrform').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $('nb-addr').value.trim();
    if (!v) return;
    ddClose();
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(v) || /^[\w-]+(\.[\w-]+)+([\/?#].*)?$/.test(v)) navigate(v);
    else navigate(ENGINES[prefs.engine].url + encodeURIComponent(v));
  });
  function paintEngine(){
    var b = $('nb-engine'), eng = ENGINES[prefs.engine];
    b.textContent = eng.label;
    b.style.background = eng.color;
    b.title = 'Поиск: ' + eng.name + ' — нажми, чтобы сменить';
    $('nb-addr').placeholder = 'Запрос в ' + eng.name + ' или адрес сайта';
  }
  $('nb-engine').addEventListener('click', function () {
    prefs.engine = prefs.engine === 'google' ? 'ddg' : 'google';
    savePrefs(); paintEngine();
    toast('Поиск через ' + ENGINES[prefs.engine].name);
    if (document.activeElement === $('nb-addr')) ddRender();
  });
  paintEngine();

  /* ================= ОТПРАВКА ВВОДА ================= */
  function sendInput(obj){
    if (dead || switching) return;
    api('/input', 'POST', obj, 12000).catch(function(){});
  }
  function navigate(url){
    setLoading(true);
    sendInput({ action:'navigate', url:url });
    canvas.focus();
    setFocusMode('browser');
  }
  function goHome(){ navigate(state.startUrl || (location.origin + '/start.html')); }
  function keyName(k){
    var map = { Enter:'⏎', Backspace:'⌫', Tab:'⇥', Escape:'Esc', ' ':'Space', ArrowUp:'↑', ArrowDown:'↓', ArrowLeft:'←', ArrowRight:'→', PageUp:'PgUp', PageDown:'PgDn', Delete:'Del' };
    return map[k] || k;
  }
  function sendKey(key, mods){
    mods = mods || {};
    var label = (mods.ctrl ? 'Ctrl+' : '') + (mods.alt ? 'Alt+' : '') + (mods.shift ? '⇧+' : '') + keyName(key);
    hudKey(label);
    sendInput({ action:'key', key:key, ctrl:!!mods.ctrl, shift:!!mods.shift, alt:!!mods.alt, meta:!!mods.meta });
  }

  /* колесо: копим дельты и шлём одним пакетом — скролл не тонет в очереди */
  var wheelX = 0, wheelY = 0, wheelT = 0;
  function wheelFlush(){
    wheelT = 0;
    var dx = clamp(wheelX, -1600, 1600), dy = clamp(wheelY, -1600, 1600);
    wheelX = 0; wheelY = 0;
    if (dx || dy) sendInput({ action:'wheel', delta_x:Math.round(dx), delta_y:Math.round(dy) });
  }
  function wheelAdd(dx, dy){
    wheelX += dx; wheelY += dy;
    if (!wheelT) wheelT = setTimeout(wheelFlush, 90);
  }
  stage.addEventListener('wheel', function (e) {
    e.preventDefault();
    var mul = e.deltaMode === 1 ? 16 : (e.deltaMode === 2 ? stage.clientHeight : 1);
    wheelAdd(e.deltaX * mul, e.deltaY * mul);
  }, { passive:false });

  /* указатель: мышь — клик сразу; палец — тап=клик, перетаскивание=скролл, долго=ПКМ */
  var pDown = null, pDrag = false, pLong = 0, pLast = null;
  function canvasPoint(e){
    var r = canvas.getBoundingClientRect();
    return {
      x: Math.round((e.clientX - r.left) / r.width * canvas.width),
      y: Math.round((e.clientY - r.top) / r.height * canvas.height)
    };
  }
  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    canvas.focus();
    setFocusMode('browser');
    try { canvas.setPointerCapture(e.pointerId); } catch(err){}
    pDown = { x:e.clientX, y:e.clientY, type:e.pointerType, btn:e.button };
    pLast = { x:e.clientX, y:e.clientY };
    pDrag = false;
    clearTimeout(pLong);
    if (e.pointerType !== 'mouse') {
      pLong = setTimeout(function () {
        if (pDown && !pDrag) {
          var p = canvasPoint({ clientX:pDown.x, clientY:pDown.y });
          sendInput({ action:'click', x:p.x, y:p.y, button:'right' });
          hudKey('ПКМ');
          try { if (navigator.vibrate) navigator.vibrate(25); } catch(err){}
          pDown = null;
        }
      }, 550);
    } else {
      var pt = canvasPoint(e);
      sendInput({ action:'click', x:pt.x, y:pt.y, button: e.button === 2 ? 'right' : 'left' });
    }
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!pDown || pDown.type === 'mouse') return;
    var dx = e.clientX - pDown.x, dy = e.clientY - pDown.y;
    if (!pDrag && Math.abs(dx) + Math.abs(dy) > 9) { pDrag = true; clearTimeout(pLong); }
    if (pDrag && pLast) {
      wheelAdd((pLast.x - e.clientX) * 2.6, (pLast.y - e.clientY) * 2.6);
      pLast = { x:e.clientX, y:e.clientY };
    }
  });
  function pUp(e){
    clearTimeout(pLong);
    if (pDown && pDown.type !== 'mouse' && !pDrag) {
      var p = canvasPoint(e);
      sendInput({ action:'click', x:p.x, y:p.y, button:'left' });
    }
    pDown = null; pDrag = false; pLast = null;
  }
  canvas.addEventListener('pointerup', pUp);
  canvas.addEventListener('pointercancel', function(){ clearTimeout(pLong); pDown = null; pDrag = false; pLast = null; });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  /* боковая рейка прокрутки: удержание = повтор */
  var holdT = 0;
  Array.prototype.slice.call(document.querySelectorAll('.nb-rbtn')).forEach(function (b) {
    var key = b.dataset.k, hold = b.dataset.hold;
    var act = function(){ sendKey(key); };
    b.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      act();
      if (hold) { clearInterval(holdT); holdT = setInterval(act, 150); }
    });
    ['pointerup','pointerleave','pointercancel'].forEach(function (ev) {
      b.addEventListener(ev, function(){ clearInterval(holdT); });
    });
    b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
  });

  /* ================= КЛАВИАТУРА ================= */
  window.addEventListener('keydown', function (e) {
    if (modal.classList.contains('on')) {
      if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
      return;
    }
    /* глобальные хоткеи — всегда, чтобы не потерять сессию */
    if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'l') { e.preventDefault(); $('nb-addr').focus(); return; }
    if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'h') { e.preventDefault(); goHome(); return; }
    if (e.key === 'F5' || (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'r')) { e.preventDefault(); setLoading(true); sendKey('F5'); return; }
    var inUI = e.target && e.target.closest && e.target.closest('#nb-shell input,#nb-shell select,#nb-shell textarea');
    if (inUI) {
      if (e.key === 'Escape') { e.target.blur(); setFocusMode('browser'); canvas.focus(); }
      return;
    }
    if (focusMode !== 'browser' || dead || switching) return;
    if (e.ctrlKey && e.key.toLowerCase() === 't') { e.preventDefault(); goHome(); return; }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
      e.preventDefault();
      hudKey(e.key === ' ' ? 'Space' : e.key);
      sendInput({ action:'type', text:e.key });
      return;
    }
    var special = ['Enter','Backspace','Tab','Escape','Delete','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'];
    if (special.indexOf(e.key) !== -1 || e.ctrlKey || e.altKey || e.metaKey) {
      if (e.key === 'Control' || e.key === 'Shift' || e.key === 'Alt' || e.key === 'Meta') return;
      e.preventDefault();
      sendKey(e.key, { ctrl:e.ctrlKey, shift:e.shiftKey, alt:e.altKey, meta:e.metaKey });
    }
  });

  /* экранная строка ввода для телефона */
  var strip = $('nb-strip'), kbd = $('nb-kbd');
  function stripOpen(on){
    strip.classList.toggle('on', on);
    $('nb-kbdtoggle').classList.toggle('on', on);
    if (on) { setFocusMode('strip'); setTimeout(function(){ kbd.focus(); }, 60); }
    else { kbd.blur(); setFocusMode('browser'); canvas.focus(); }
    setTimeout(fitCanvas, 80);
  }
  $('nb-kbdtoggle').addEventListener('click', function(){ stripOpen(!strip.classList.contains('on')); });
  $('nb-kbdclose').addEventListener('click', function(){ stripOpen(false); });
  kbd.addEventListener('input', function () {
    var v = kbd.value;
    if (v) {
      sendInput({ action:'type', text:v });
      hudKey('⌨ ' + trunc(v, 14));
      kbd.value = '';
    }
  });
  kbd.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); sendKey('Enter'); }
    else if (e.key === 'Backspace') { e.preventDefault(); sendKey('Backspace'); }
    else if (e.key === 'Tab') { e.preventDefault(); sendKey('Tab'); }
    else if (e.key === 'Escape') { e.preventDefault(); stripOpen(false); }
    else if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'].indexOf(e.key) !== -1) { e.preventDefault(); sendKey(e.key); }
  });
  kbd.addEventListener('focus', function(){ setFocusMode('strip'); });
  $('nb-kbdenter').addEventListener('click', function(){ sendKey('Enter'); kbd.focus(); });
  $('nb-kbdbksp').addEventListener('click', function(){ sendKey('Backspace'); kbd.focus(); });
  $('nb-kbdesc').addEventListener('click', function(){ sendKey('Escape'); kbd.focus(); });

  /* навигационные кнопки */
  $('nb-back').addEventListener('click', function(){ sendKey('ArrowLeft', { alt:true }); });
  $('nb-fwd').addEventListener('click', function(){ sendKey('ArrowRight', { alt:true }); });
  $('nb-reload').addEventListener('click', function(){ setLoading(true); sendKey('F5'); });
  $('nb-home').addEventListener('click', goHome);
  $('nb-newtab').addEventListener('click', goHome);

  /* ================= ПАНЕЛЬ НАСТРОЕК ================= */
  var panel = $('nb-panel');
  function buildPanel(){
    var perks = state.perks;
    var lock = '<span class="nb-lock">PRO</span>';
    var disC = perks.customization ? '' : ' disabled';
    var disP = perks.proxy ? '' : ' disabled';
    var disS = perks.serverChoice ? '' : ' disabled';
    var themeOpts = Object.keys(THEMES).map(function (k) {
      return '<option value="' + k + '"' + (prefs.theme === k ? ' selected' : '') + '>' + k + '</option>';
    }).join('');
    var resOpts = state.resolutions.map(function (r) {
      var sel = (state.settings.width === r[0] && state.settings.height === r[1]) ? ' selected' : '';
      return '<option value="' + r[0] + 'x' + r[1] + '"' + sel + '>' + r[0] + '×' + r[1] + '</option>';
    }).join('');
    var uaOpts = Object.keys(UA_LIST).map(function (k) {
      return '<option value="' + esc(k) + '"' + ((state.settings.userAgent || '') === k ? ' selected' : '') + '>' + UA_LIST[k] + '</option>';
    }).join('');
    var nodeOpts = (state.nodes || []).map(function (n) {
      var mark = n.online ? (n.busy ? ' · занят' : ' · свободен') : ' · офлайн';
      return '<option value="' + n.id + '"' + (state.node && state.node.id === n.id ? ' selected' : '') + '>' + esc(n.label) + ' · ' + (n.tier === 'paid' ? 'Pro' : 'Free') + mark + '</option>';
    }).join('') || '<option>загрузка…</option>';

    panel.innerHTML =
      '<div class="nb-grp"><h4>Сессия</h4>' +
        '<div class="nb-row"><label>Тариф</label><output>' + esc(state.plan) + '</output></div>' +
        '<div class="nb-row"><label>Осталось</label><output id="nb-o-left">--:--</output></div>' +
        '<div class="nb-row"><label>В работе</label><output id="nb-o-elapsed">00:00</output></div>' +
        '<div class="nb-row"><label>Простой до</label><output>' + Math.round((state.idleTimeoutSec || 0) / 60) + ' мин</output></div>' +
        '<div class="nb-row"><label>Узел</label><output id="nb-o-node">' + esc(state.node ? state.node.label : '—') + '</output></div>' +
      '</div>' +
      '<div class="nb-grp"><h4>Тема <span class="nb-free">FREE</span></h4>' +
        '<div class="nb-row"><label>Палитра</label></div><select class="nb-ctl" id="nb-c-theme">' + themeOpts + '</select>' +
        '<div class="nb-row"><label>Акцент</label><input type="color" class="nb-ctl" id="nb-c-accent" value="' + (prefs.accent || THEMES[prefs.theme].ac) + '" style="width:80px;flex:0 0 auto"></div>' +
      '</div>' +
      '<div class="nb-grp"><h4>Оформление ' + (perks.customization ? '' : lock) + '</h4>' +
        '<div class="nb-row"><label>Скругление</label><output id="nb-o-radius">' + prefs.radius + 'px</output></div>' +
        '<input type="range" class="nb-ctl" id="nb-c-radius" min="0" max="26" step="1" value="' + prefs.radius + '"' + disC + '>' +
        '<div class="nb-row"><label>Плотность</label><output id="nb-o-density">' + prefs.density + '%</output></div>' +
        '<input type="range" class="nb-ctl" id="nb-c-density" min="80" max="130" step="5" value="' + prefs.density + '"' + disC + '>' +
        '<div class="nb-row"><label>Свечение</label><output id="nb-o-glow">' + prefs.glow + '</output></div>' +
        '<input type="range" class="nb-ctl" id="nb-c-glow" min="0" max="120" step="5" value="' + prefs.glow + '"' + disC + '>' +
        '<div class="nb-row"><label>Сетка на фоне</label><input type="checkbox" class="nb-ctl" id="nb-c-grid" style="width:18px"' + (prefs.grid ? ' checked' : '') + disC + '></div>' +
      '</div>' +
      '<div class="nb-grp"><h4>Поток кадров <span class="nb-free">FREE</span></h4>' +
        '<div class="nb-row"><label>Качество</label><output id="nb-o-quality">' + prefs.quality + '</output></div>' +
        '<input type="range" class="nb-ctl" id="nb-c-quality" min="30" max="90" step="5" value="' + prefs.quality + '">' +
        '<div class="nb-row"><label>Плавность (до ' + state.fpsMax + ')</label><output id="nb-o-fps">' + prefs.fps + ' fps</output></div>' +
        '<input type="range" class="nb-ctl" id="nb-c-fps" min="' + state.fpsMin + '" max="' + state.fpsMax + '" step="1" value="' + prefs.fps + '">' +
        '<div class="nb-row"><label>Вписывание</label></div>' +
        '<select class="nb-ctl" id="nb-c-fit"><option value="contain"' + (prefs.fit === 'contain' ? ' selected' : '') + '>Целиком</option><option value="cover"' + (prefs.fit === 'cover' ? ' selected' : '') + '>Заполнить</option></select>' +
      '</div>' +
      '<div class="nb-grp"><h4>Браузер ' + (perks.customization ? '' : lock) + '</h4>' +
        '<div class="nb-row"><label>Разрешение</label></div><select class="nb-ctl" id="nb-c-res"' + disC + '>' + resOpts + '</select>' +
        '<div class="nb-row"><label>User-Agent</label></div><select class="nb-ctl" id="nb-c-ua"' + disC + '>' + uaOpts + '</select>' +
      '</div>' +
      '<div class="nb-grp"><h4>Прокси ' + (perks.proxy ? '' : lock) + '</h4>' +
        '<input type="text" class="nb-ctl" id="nb-c-proxy" placeholder="host:port или host:port:логин:пароль" value="' + esc(prefs.proxy || '') + '"' + disP + '>' +
        '<div class="nb-row" style="margin-top:8px"><button class="nb-btn pri" id="nb-c-proxy-apply" type="button"' + disP + '>Применить</button><button class="nb-btn" id="nb-c-proxy-off" type="button"' + disP + '>Без прокси</button></div>' +
        '<div class="nb-row"><label>Статус</label><output id="nb-o-proxy">' + (state.settings.proxy ? 'включён' : 'выключен') + '</output></div>' +
      '</div>' +
      '<div class="nb-grp"><h4>Сервер ' + (perks.serverChoice ? '' : lock) + '</h4>' +
        '<select class="nb-ctl" id="nb-c-node"' + disS + '>' + nodeOpts + '</select>' +
        '<div class="nb-row" style="margin-top:8px"><button class="nb-btn pri" id="nb-c-node-go" type="button"' + disS + '>Переключить</button><button class="nb-btn" id="nb-c-node-refresh" type="button">Обновить</button></div>' +
      '</div>' +
      '<div class="nb-grp"><h4>Действия</h4>' +
        '<div class="nb-row"><button class="nb-btn" id="nb-c-reset" type="button">Сброс</button><button class="nb-btn" id="nb-c-rand" type="button">Случайно</button><button class="nb-btn" id="nb-c-export" type="button">Экспорт</button></div>' +
        '<div class="nb-row" style="margin-top:8px"><button class="nb-btn dgr" id="nb-c-end" type="button" style="width:100%">Завершить и уничтожить данные</button></div>' +
        '<div class="nb-hint">Ctrl+L — адрес · Ctrl+H — домой · F5 — обновить · колесо и перетаскивание — прокрутка · долгое нажатие — правый клик</div>' +
      '</div>';
    if (dead) { var eb = $('nb-c-end'); if (eb) eb.disabled = true; }
  }
  function applySettings(patch, note){
    return api('/settings', 'POST', patch, 15000).then(function (d) {
      if (d.settings) state.settings = d.settings;
      if (note) toast(note);
      fitCanvas();
      return d;
    }).catch(function (e) { if (e.message !== 'ended') toast('Не применено: ' + e.message); });
  }
  panel.addEventListener('input', function (e) {
    var id = e.target.id, v = e.target.value;
    if (id === 'nb-c-accent') { prefs.accent = v; savePrefs(); paint(); }
    else if (id === 'nb-c-radius') { prefs.radius = +v; $('nb-o-radius').textContent = v + 'px'; savePrefs(); paint(); }
    else if (id === 'nb-c-density') { prefs.density = +v; $('nb-o-density').textContent = v + '%'; savePrefs(); paint(); }
    else if (id === 'nb-c-glow') { prefs.glow = +v; $('nb-o-glow').textContent = v; savePrefs(); paint(); }
    else if (id === 'nb-c-quality') { prefs.quality = +v; $('nb-o-quality').textContent = v; savePrefs(); }
    else if (id === 'nb-c-fps') {
      prefs.fps = clamp(+v, state.fpsMin, state.fpsMax);
      $('nb-o-fps').textContent = prefs.fps + ' fps'; savePrefs();
    }
  });
  panel.addEventListener('change', function (e) {
    var id = e.target.id, v = e.target.value;
    if (id === 'nb-c-theme') { prefs.theme = v; prefs.accent = ''; savePrefs(); paint(); buildPanel(); }
    else if (id === 'nb-c-grid') { prefs.grid = e.target.checked; savePrefs(); paint(); }
    else if (id === 'nb-c-fit') { prefs.fit = v; savePrefs(); paint(); fitCanvas(); }
    else if (id === 'nb-c-quality') applySettings({ quality: prefs.quality });
    else if (id === 'nb-c-fps') applySettings({ fps: prefs.fps }, 'Плавность: ' + prefs.fps + ' fps');
    else if (id === 'nb-c-res') { var wh = v.split('x'); applySettings({ width:+wh[0], height:+wh[1] }, 'Разрешение применено'); }
    else if (id === 'nb-c-ua') applySettings({ userAgent: v }, 'User-Agent применён');
  });
  panel.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || b.disabled) return;
    var id = b.id;
    if (id === 'nb-c-end') askEnd();
    else if (id === 'nb-c-proxy-apply') {
      prefs.proxy = $('nb-c-proxy').value.trim(); savePrefs();
      if (!prefs.proxy) { toast('Укажите прокси'); return; }
      applySettings({ proxy: prefs.proxy }, 'Прокси применён').then(function () {
        var o = $('nb-o-proxy'); if (o) o.textContent = state.settings.proxy ? 'включён' : 'выключен';
      });
    }
    else if (id === 'nb-c-proxy-off') {
      prefs.proxy = ''; savePrefs(); $('nb-c-proxy').value = '';
      applySettings({ proxy: '' }, 'Прокси отключён').then(function () {
        var o = $('nb-o-proxy'); if (o) o.textContent = 'выключен';
      });
    }
    else if (id === 'nb-c-node-refresh') loadNodes();
    else if (id === 'nb-c-node-go') {
      var nid = $('nb-c-node').value;
      if (!nid || (state.node && nid === state.node.id)) { toast('Этот сервер уже используется'); return; }
      confirmBox('Переключить сервер?', 'Текущая сессия будет завершена, её данные уничтожены. Новая откроется на выбранном узле.', 'Переключить', function(){ switchNode(nid); });
    }
    else if (id === 'nb-c-reset') {
      prefs.theme = 'midnight'; prefs.accent = ''; prefs.radius = 12; prefs.density = 100;
      prefs.quality = 55; prefs.fps = clamp(15, state.fpsMin, state.fpsMax);
      prefs.fit = 'contain'; prefs.glow = 50; prefs.grid = false;
      savePrefs(); paint(); buildPanel(); fitCanvas();
      applySettings({ quality: 55, fps: prefs.fps });
      toast('Настройки сброшены');
    }
    else if (id === 'nb-c-rand') {
      var keys = Object.keys(THEMES);
      prefs.theme = keys[Math.floor(Math.random() * keys.length)];
      prefs.accent = '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
      prefs.radius = Math.floor(Math.random() * 27);
      prefs.density = 80 + Math.floor(Math.random() * 11) * 5;
      prefs.glow = Math.floor(Math.random() * 25) * 5;
      prefs.grid = Math.random() > 0.5;
      savePrefs(); paint(); buildPanel(); fitCanvas();
      toast('Случайное оформление');
    }
    else if (id === 'nb-c-export') {
      try {
        var blob = new Blob([JSON.stringify({ plan: state.plan, node: state.node, settings: state.settings, ui: prefs }, null, 2)], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'nexus-settings.json';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1500);
        toast('Настройки сохранены в файл');
      } catch (err) { toast('Браузер не дал сохранить файл'); }
    }
  });
  function panelToggle(force){
    var on = force !== undefined ? force : !panel.classList.contains('on');
    panel.classList.toggle('on', on);
    $('nb-gear').classList.toggle('on', on);
    prefs.panelOpen = on; savePrefs();
    setTimeout(fitCanvas, 300);
  }
  $('nb-gear').addEventListener('click', function(){ panelToggle(); });

  /* ================= СТАТУС / ТАЙМЕР ================= */
  function refreshStatus(){
    if (dead || switching) return;
    var t0 = NOW();
    api('', 'GET', undefined, 12000).then(function (d) {
      var ping = Math.round(NOW() - t0);
      var pe = $('nb-stping');
      pe.textContent = ping + ' ms';
      pe.className = 'nb-chip ' + (ping < 300 ? 'good' : ping < 800 ? 'mid' : 'bad');
      var rebuild = false;
      if (d.perks && JSON.stringify(d.perks) !== JSON.stringify(state.perks)) { state.perks = d.perks; rebuild = true; }
      if (d.plan && d.plan !== state.plan) { state.plan = d.plan; rebuild = true; }
      state.settings = d.settings || state.settings;
      state.resolutions = d.resolutions || state.resolutions;
      state.node = d.node || state.node;
      state.startUrl = d.startUrl || state.startUrl;
      state.idleTimeoutSec = d.idleTimeoutSec || 0;
      if (d.fps) {
        var nMin = d.fps.min || 10, nMax = d.fps.max || 25;
        if (nMin !== state.fpsMin || nMax !== state.fpsMax) { state.fpsMin = nMin; state.fpsMax = nMax; rebuild = true; }
      }
      state.total = (d.expiresInSec || 0) + 1;
      endsAt = Date.now() + (d.expiresInSec || 0) * 1000;
      if (d.createdAt) startedAt = d.createdAt;
      if (d.url) updateUrl(d.url);
      $('nb-stnode').textContent = state.node ? state.node.label : 'узел';
      $('nb-stplan').textContent = state.plan;
      $('nb-stres').textContent = (state.settings.width || 1280) + '×' + (state.settings.height || 800);
      var on = $('nb-o-node'); if (on) on.textContent = state.node ? state.node.label : '—';
      var op = $('nb-o-proxy'); if (op) op.textContent = state.settings.proxy ? 'включён' : 'выключен';
      var clamped = clamp(prefs.fps, state.fpsMin, state.fpsMax);
      if (clamped !== prefs.fps) { prefs.fps = clamped; savePrefs(); rebuild = true; }
      if (rebuild) buildPanel();
      else {
        var f = $('nb-c-fps');
        if (f) { f.min = state.fpsMin; f.max = state.fpsMax; f.value = prefs.fps; }
        var of = $('nb-o-fps'); if (of) of.textContent = prefs.fps + ' fps';
      }
      tick();
    }).catch(function (e) {
      if (e.message !== 'ended' && !firstFrame) overlay('Сервер недоступен', e.message || 'Повторяю подключение…', false, true);
    });
  }
  function tick(){
    if (dead) return;
    var left = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
    $('nb-clock').textContent = fmt(left);
    var ol = $('nb-o-left'); if (ol) ol.textContent = fmt(left);
    var oe = $('nb-o-elapsed'); if (oe) oe.textContent = fmt((Date.now() - startedAt) / 1000);
    var frac = state.total > 0 ? left / state.total : 0;
    var ring = document.querySelector('#nb-ring .fgc');
    if (ring) ring.setAttribute('stroke-dashoffset', String((62.83 * (1 - frac)).toFixed(2)));
    var box = $('nb-timer');
    box.classList.toggle('warn', left <= 300 && left > 60);
    box.classList.toggle('crit', left <= 60 && left > 0);
    if (left <= 0 && endsAt > 0) {
      api('', 'DELETE', undefined, 8000).catch(function(){});
      kill('Время сессии истекло.');
    }
  }
  function loadNodes(){
    fetch('/api/nodes', { credentials:'same-origin', cache:'no-store' })
      .then(function(r){ return r.json(); })
      .then(function(d){ state.nodes = d.nodes || []; buildPanel(); })
      .catch(function(){});
  }

  /* ================= УХОД СО СТРАНИЦЫ ================= */
  function sayBye(){
    if (!sid || dead) return;
    try { navigator.sendBeacon('/api/session/' + sid + '/bye', new Blob(['{}'], { type:'application/json' })); } catch(e){}
    try {
      var h = { 'content-type':'application/json', 'x-nexus-origin':location.origin };
      if (token) h['x-nexus-session-token'] = token;
      fetch('/api/session/' + sid + '/bye', { method:'POST', headers:h, credentials:'same-origin', keepalive:true, body:'{}' });
    } catch(e){}
  }
  window.addEventListener('pagehide', sayBye);
  window.addEventListener('beforeunload', function(){ stopLoops(); sayBye(); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) sayBye();
    else if (!dead && !switching) {
      clearTimeout(pumpTimer);
      refreshStatus();
      pump();
    }
  });

  /* ================= СТАРТ ================= */
  if (!/^[a-f0-9]{12}$/.test(sid)) {
    overlay('Ссылка на сессию недействительна', 'Идентификатор сессии отсутствует или повреждён. Создайте новую сессию.', true, false);
    buildPanel();
    fitCanvas();
    return;
  }
  var openDefault = prefs.panelOpen === null ? window.innerWidth >= 1100 : !!prefs.panelOpen;
  panelToggle(openDefault);
  buildPanel();
  fitCanvas();
  setFocusMode('browser');
  refreshStatus();
  loadNodes();
  setLoading(true);
  pump();
  statT = setInterval(refreshStatus, 5000);
  clockT = setInterval(tick, 1000);
  try {
    if (!sessionStorage.getItem('nb_hint')) {
      sessionStorage.setItem('nb_hint', '1');
      setTimeout(function(){ toast('Колесо мыши и перетаскивание пальцем — прокрутка страницы'); }, 1200);
    }
  } catch(e){}
})();
