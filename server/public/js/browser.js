(function () {
  'use strict';
  if (window.__NB3__) return;
  window.__NB3__ = true;

  /* ---------- шрифты лендинга ---------- */
  if (!document.querySelector('link[data-nb-fonts]')) {
    var fl = document.createElement('link');
    fl.rel = 'stylesheet';
    fl.setAttribute('data-nb-fonts', '1');
    fl.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Unbounded:wght@500;700;800&display=swap';
    document.head.appendChild(fl);
  }

  /* ---------- палитра лендинга + 4 альтернативы ---------- */
  var THEMES = {
    nexus:    { bg:'#0b0e14', sf:'#121722', sf2:'#1a2130', ln:'#232c3d', tx:'#e8eef8', dm:'#8fa0b3', ac:'#4f7cff', ac2:'#8b5cf6', ac3:'#38bdf8' },
    aurora:   { bg:'#04100f', sf:'#0a1c1b', sf2:'#0f2725', ln:'#17322f', tx:'#dff5ef', dm:'#84a8a1', ac:'#2ee6a8', ac2:'#22d3ee', ac3:'#a3e635' },
    ember:    { bg:'#120806', sf:'#1d100c', sf2:'#271711', ln:'#3a201a', tx:'#fbe9e2', dm:'#b39287', ac:'#ff6b35', ac2:'#ffb020', ac3:'#ff4d5e' },
    magenta:  { bg:'#0d0714', sf:'#170e22', sf2:'#20142e', ln:'#2e1f42', tx:'#f2e8fb', dm:'#a08fb3', ac:'#e879f9', ac2:'#8b5cf6', ac3:'#38bdf8' },
    contrast: { bg:'#000000', sf:'#0b0b0b', sf2:'#141414', ln:'#3a3a3a', tx:'#ffffff', dm:'#c8c8c8', ac:'#ffd400', ac2:'#00e5ff', ac3:'#3ddc84' }
  };
  var OK = '#3ddc84', WARN = '#ffb020', BAD = '#ff4d5e', INFO = '#38bdf8';
  var UA_LIST = {
    '': 'Chrome · Windows (по умолчанию)',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36': 'Chrome · macOS',
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36': 'Chrome · Android',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1': 'Safari · iPhone'
  };
  var ENGINES = {
    google: { label:'G', name:'Google', url:'https://www.google.com/search?q=', color:'#4285f4' },
    ddg:    { label:'D', name:'DuckDuckGo', url:'https://duckduckgo.com/?q=', color:'#de5833' }
  };
  var MARKS = [
    { n:'YouTube', u:'https://www.youtube.com', c:'#ff3b30', svg:'<rect x="1" y="4.5" width="22" height="15" rx="4.6" fill="currentColor"/><path d="M10 8.5 16.4 12 10 15.5z" fill="#fff"/>' },
    { n:'GitHub', u:'https://github.com', c:'#c9d1d9', svg:'<path fill="currentColor" d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55 0-.27-.01-1.17-.02-2.12-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.25 5.67.41.35.77 1.05.77 2.12 0 1.53-.01 2.76-.01 3.14 0 .3.2.66.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"/>' },
    { n:'Habr', u:'https://habr.com', c:'#62a8c9', svg:'<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M6 4.5v15M18 4.5v15M6 12h12"/>' },
    { n:'Wikipedia', u:'https://ru.wikipedia.org', c:'#c8d4ff', svg:'<path fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" d="M2.5 5.5 6.6 19 12 8.4 17.4 19 21.5 5.5"/>' },
    { n:'Gmail', u:'https://mail.google.com', c:'#ea4335', svg:'<path fill="currentColor" d="M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73l-6.545 4.905-6.545-4.905v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.907 1.528-1.145C21.69 2.28 24 3.434 24 5.457z"/>' },
    { n:'Maps', u:'https://maps.google.com', c:'#34a853', svg:'<path fill="currentColor" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.6A2.6 2.6 0 1 0 12 6.4a2.6 2.6 0 0 0 0 5.2z"/>' },
    { n:'Переводчик', u:'https://translate.google.com', c:'#4285f4', svg:'<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M3 5h9M7.5 5v2.5c0 4-2 6.5-4.5 8M5 9.5c1.2 3 3.5 5 6 6M13 20l4.5-11L22 20M14.8 16h5.4"/>' },
    { n:'Новости', u:'https://news.google.com', c:'#fbbc05', svg:'<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 5h13v14H5a2 2 0 0 1-2-2V5z"/><path d="M17 8h3v9a2 2 0 0 1-2 2M7 9h7M7 13h7M7 17h5"/>' }
  ];
  var LS = 'nx_ui_prefs', LSH = 'nb_hist_v3';
  var RM = false; try { RM = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  var NOW = (window.performance && performance.now) ? function(){ return performance.now(); } : function(){ return Date.now(); };

  var D = { theme:'nexus', accent:'', radius:14, density:100, quality:50, fps:18, fit:'contain', glow:46, grid:true, zoom:100, engine:'google', proxy:'', panel:true };
  var prefs = {}; Object.keys(D).forEach(function(k){ prefs[k] = D[k]; });
  try { var sv = JSON.parse(localStorage.getItem(LS) || '{}'); Object.keys(D).forEach(function(k){ if (sv[k] !== undefined && sv[k] !== null) prefs[k] = sv[k]; }); } catch (e) {}
  if (!THEMES[prefs.theme]) prefs.theme = 'nexus';
  if (!ENGINES[prefs.engine]) prefs.engine = 'google';
  function cl(v,a,b){ v=+v; if(!isFinite(v)) v=a; return Math.max(a,Math.min(b,v)); }
  prefs.quality = cl(prefs.quality,30,90); prefs.fps = cl(prefs.fps,10,30);
  prefs.radius = cl(prefs.radius,0,26); prefs.density = cl(prefs.density,80,130);
  prefs.glow = cl(prefs.glow,0,120); prefs.zoom = cl(prefs.zoom,60,170);
  function save(){ try { localStorage.setItem(LS, JSON.stringify(prefs)); } catch(e){} }
  function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function trunc(s,n){ s=String(s||''); return s.length>n ? s.slice(0,n-1)+'…' : s; }
  function rgba(hex,a){
    var h=String(hex||'').replace('#','');
    if(h.length===3) h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    if(!/^[0-9a-f]{6}$/i.test(h)) return 'rgba(79,124,255,'+a+')';
    var n=parseInt(h,16);
    return 'rgba('+((n>>16)&255)+','+((n>>8)&255)+','+(n&255)+','+a+')';
  }
  function fmt(sec){
    sec=Math.max(0,Math.floor(sec));
    var h=Math.floor(sec/3600), m=Math.floor((sec%3600)/60), s=sec%60, p=function(n){return String(n).padStart(2,'0');};
    return h>0 ? h+':'+p(m)+':'+p(s) : p(m)+':'+p(s);
  }

  var qs = new URLSearchParams(location.search);
  var sid = qs.get('sid') || '', token = qs.get('token') || '';
  if (!token) { try { if (sessionStorage.getItem('nx_sid')===sid) token = sessionStorage.getItem('nx_tok')||''; } catch(e){} }
  if (sid && token) { try { sessionStorage.setItem('nx_sid',sid); sessionStorage.setItem('nx_tok',token); } catch(e){} }

  /* ---------- стили ---------- */
  var st = document.createElement('style');
  document.head.appendChild(st);
  function paint(){
    var t = THEMES[prefs.theme] || THEMES.nexus;
    var a = prefs.accent || t.ac;
    var d = prefs.density/100;
    var pad = Math.round(10*d), gap = Math.round(8*d), fs = Math.max(11, Math.round(13*d));
    st.textContent =
':root{--bg:'+t.bg+';--sf:'+t.sf+';--sf2:'+t.sf2+';--ln:'+t.ln+';--tx:'+t.tx+';--dm:'+t.dm+';--ac:'+a+';--ac2:'+t.ac2+';--ac3:'+t.ac3+
';--ok:'+OK+';--warn:'+WARN+';--bad:'+BAD+';--info:'+INFO+';--r:'+prefs.radius+'px;--pad:'+pad+'px;--gap:'+gap+'px;--fs:'+fs+'px;--glow:'+prefs.glow+'px}' +
'html,body{height:100%;margin:0;padding:0;overflow:hidden!important;background:var(--bg)!important;color:var(--tx)!important}' +
'#nb,#nb *{box-sizing:border-box}' +
'#nb{display:flex;flex-direction:column;height:100vh;height:100dvh;overflow:hidden;user-select:none;-webkit-user-select:none;position:relative;' +
'font:var(--fs)/1.45 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:var(--tx)}' +
'#nb-bg{position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden}' +
'#nb-bg .orb{position:absolute;border-radius:50%;filter:blur(70px);opacity:.5;mix-blend-mode:screen}' +
'#nb-bg .o1{width:52vw;height:52vw;left:-14vw;top:-18vw;background:radial-gradient(circle at 40% 40%,var(--ac),transparent 66%)}' +
'#nb-bg .o2{width:44vw;height:44vw;right:-12vw;top:-8vw;background:radial-gradient(circle at 55% 45%,var(--ac2),transparent 66%)}' +
'#nb-bg .o3{width:40vw;height:40vw;left:34vw;bottom:-20vw;background:radial-gradient(circle at 50% 50%,var(--ac3),transparent 68%);opacity:.32}' +
'#nb-bg .grid{position:absolute;inset:0;opacity:'+(prefs.grid?'.5':'0')+';background-image:linear-gradient('+rgba(t.ln,.55)+' 1px,transparent 1px),linear-gradient(90deg,'+rgba(t.ln,.55)+' 1px,transparent 1px);background-size:46px 46px;transition:opacity .3s}' +
'#nb-bg .vig{position:absolute;inset:0;background:radial-gradient(130% 100% at 50% 0%,transparent 42%,'+rgba(t.bg,.86)+' 100%)}' +
'#nb>*:not(#nb-bg){position:relative;z-index:1}' +
'#nb ::selection{background:'+rgba(a,.42)+';color:#fff}' +
'#nb *{scrollbar-width:thin;scrollbar-color:var(--ac) var(--bg)}' +
'#nb *::-webkit-scrollbar,#nb-dd::-webkit-scrollbar{width:10px;height:10px}' +
'#nb *::-webkit-scrollbar-track,#nb-dd::-webkit-scrollbar-track{background:var(--bg);border-radius:99px}' +
'#nb *::-webkit-scrollbar-thumb,#nb-dd::-webkit-scrollbar-thumb{background:linear-gradient(var(--ac),var(--ac2));border-radius:99px;border:2px solid var(--bg)}' +
'#nb *::-webkit-scrollbar-thumb:hover,#nb-dd::-webkit-scrollbar-thumb:hover{background:var(--ac)}' +
'#nb *::-webkit-scrollbar-corner{background:var(--bg)}' +

'.nb-btn{position:relative;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:9px 14px;' +
'border-radius:calc(var(--r) - 2px);border:1px solid var(--ln);background:linear-gradient(160deg,var(--sf2),var(--sf));color:var(--tx);' +
'font:600 var(--fs)/1 Inter,sans-serif;cursor:pointer;white-space:nowrap;transition:transform .16s cubic-bezier(.2,.8,.3,1),border-color .16s,box-shadow .22s,filter .2s}' +
'.nb-btn:hover:not(:disabled){border-color:var(--ac);transform:translateY(-2px);box-shadow:0 10px 26px '+rgba(a,.3)+'}' +
'.nb-btn:active:not(:disabled){transform:translateY(0) scale(.95)}' +
'.nb-btn:focus-visible{outline:2px solid var(--ac);outline-offset:2px}' +
'.nb-btn:disabled{cursor:not-allowed;background:var(--bg);border-style:dashed;color:var(--dm);box-shadow:none;transform:none;opacity:.75}' +
'.nb-btn.pri{background:linear-gradient(135deg,var(--ac),var(--ac2));border-color:transparent;color:#fff;box-shadow:0 8px 22px '+rgba(a,.34)+'}' +
'.nb-btn.pri:hover:not(:disabled){filter:brightness(1.1);box-shadow:0 14px 32px '+rgba(a,.46)+'}' +
'.nb-btn.dgr{border-color:'+rgba(BAD,.45)+';color:#ffb4ba}' +
'.nb-btn.dgr:hover:not(:disabled){border-color:var(--bad);color:#fff;background:linear-gradient(160deg,#2a1216,#1a0d10);box-shadow:0 10px 26px '+rgba(BAD,.32)+'}' +
'.nb-btn.on{border-color:var(--ac);color:#fff;background:linear-gradient(135deg,'+rgba(a,.28)+','+rgba(t.ac2,.22)+')}' +
'.nb-ico{width:34px;height:34px;padding:0;font-size:15px;flex:0 0 auto}' +
'.nb-rip{position:absolute;border-radius:50%;pointer-events:none;background:'+rgba(a,.4)+';transform:scale(0);animation:nbRip .52s ease-out forwards}' +
'@keyframes nbRip{to{transform:scale(2.7);opacity:0}}' +

'#nb-tabs{flex:0 0 auto;display:flex;align-items:center;gap:6px;padding:9px 12px 0;background:linear-gradient(180deg,var(--sf),'+rgba(t.bg,.6)+');border-bottom:1px solid var(--ln)}' +
'.nb-dots{display:flex;gap:6px;margin:0 8px 9px 2px}' +
'.nb-dots i{width:11px;height:11px;border-radius:50%;display:block;box-shadow:0 0 8px currentColor}' +
'.nb-dots i:nth-child(1){background:#ff5f57;color:#ff5f57}.nb-dots i:nth-child(2){background:#febc2e;color:#febc2e}.nb-dots i:nth-child(3){background:#28c840;color:#28c840}' +
'#nb-brand{font:800 15px/1 Unbounded,Inter,sans-serif;letter-spacing:.04em;margin:0 10px 9px 2px;white-space:nowrap}' +
'#nb-brand b{color:var(--ac)}' +
'#nb-tab{display:flex;align-items:center;gap:8px;max-width:270px;min-width:130px;padding:9px 14px;border-radius:calc(var(--r) - 2px) calc(var(--r) - 2px) 0 0;' +
'background:var(--bg);border:1px solid var(--ln);border-bottom:none;font-size:calc(var(--fs) - 1px);position:relative;top:1px;transition:border-color .2s,box-shadow .2s}' +
'#nb-tab:hover{border-color:var(--ac);box-shadow:0 -4px 16px '+rgba(a,.2)+'}' +
'#nb-fav{width:16px;height:16px;border-radius:4px;flex:0 0 auto;background:var(--sf2);object-fit:contain}' +
'#nb-tabtitle{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
'#nb-tabspin{width:12px;height:12px;border-radius:50%;border:2px solid var(--ln);border-top-color:var(--ac);display:none;flex:0 0 auto}' +
'#nb-tab.load #nb-tabspin{display:block;animation:nbSpin .8s linear infinite}' +
'#nb-tab.load #nb-fav{display:none}' +
'@keyframes nbSpin{to{transform:rotate(360deg)}}' +
'#nb-newtab{width:30px;height:30px;margin-bottom:8px;border-radius:9px;border:1px solid transparent;background:transparent;color:var(--dm);font-size:18px;cursor:pointer;transition:.16s}' +
'#nb-newtab:hover{background:var(--sf2);border-color:var(--ac);color:#fff;transform:translateY(-1px)}' +
'.nb-sp{flex:1 1 auto}' +
'#nb-gear{width:33px;height:33px;margin-bottom:8px;border-radius:10px;border:1px solid var(--ln);background:var(--sf2);color:var(--dm);cursor:pointer;display:grid;place-items:center;transition:.2s}' +
'#nb-gear:hover,#nb-gear.on{color:#fff;border-color:var(--ac);box-shadow:0 0 16px '+rgba(a,.4)+'}' +
'#nb-gear svg{width:16px;height:16px;transition:transform .35s cubic-bezier(.2,.8,.3,1)}' +
'#nb-gear.on svg{transform:rotate(90deg)}' +

'#nb-bar{flex:0 0 auto;display:flex;align-items:center;gap:var(--gap);padding:var(--pad) 12px;background:'+rgba(t.bg,.72)+';border-bottom:1px solid var(--ln);flex-wrap:wrap}' +
'#nb-aform{flex:1 1 260px;min-width:180px;display:flex;position:relative}' +
'#nb-awrap{flex:1;display:flex;align-items:center;gap:8px;padding:0 6px 0 13px;height:40px;border-radius:99px;border:1px solid var(--ln);background:linear-gradient(160deg,var(--sf2),var(--sf));transition:border-color .18s,box-shadow .25s}' +
'#nb-awrap:hover{border-color:'+rgba(a,.6)+'}' +
'#nb-awrap:focus-within{border-color:var(--ac);box-shadow:0 0 0 3px '+rgba(a,.2)+',0 0 20px '+rgba(a,.24)+'}' +
'#nb-lock{display:grid;place-items:center;color:var(--ok);flex:0 0 auto;transition:color .2s}' +
'#nb-lock.bad{color:var(--warn)}' +
'#nb-lock svg{width:14px;height:14px}' +
'#nb-addr{flex:1 1 auto;min-width:0;border:none;outline:none;background:transparent;color:var(--tx);font:500 var(--fs)/1 Inter,sans-serif;user-select:text;-webkit-user-select:text}' +
'#nb-addr::placeholder{color:var(--dm)}' +
'#nb-eng{width:27px;height:27px;flex:0 0 auto;border-radius:8px;border:none;cursor:pointer;font:800 12px/1 Inter,sans-serif;color:#fff;transition:transform .16s,box-shadow .2s}' +
'#nb-eng:hover{transform:scale(1.12) rotate(-5deg);box-shadow:0 5px 14px rgba(0,0,0,.45)}' +
'#nb-timer{display:flex;align-items:center;gap:8px;padding:7px 13px;border-radius:99px;border:1px solid var(--ln);background:var(--sf);font:700 calc(var(--fs) - 1px)/1 ui-monospace,Menlo,Consolas,monospace;transition:.3s}' +
'#nb-timer.warn{border-color:var(--warn);color:var(--warn)}' +
'#nb-timer.crit{border-color:var(--bad);color:var(--bad);animation:nbPulse .8s infinite}' +
'@keyframes nbPulse{50%{opacity:.5}}' +
'#nb-ring{width:20px;height:20px;transform:rotate(-90deg);flex:0 0 auto}' +
'#nb-ring circle{fill:none;stroke-width:3}#nb-ring .bgc{stroke:var(--ln)}' +
'#nb-ring .fgc{stroke:var(--ac);stroke-linecap:round;transition:stroke-dashoffset .9s linear}' +

'#nb-dd{position:absolute;z-index:40;left:0;right:0;top:calc(100% + 6px);max-height:270px;overflow-y:auto;border-radius:calc(var(--r) + 2px);' +
'border:1px solid var(--ln);background:linear-gradient(170deg,var(--sf2),var(--sf));box-shadow:0 20px 48px rgba(0,0,0,.6);display:none}' +
'#nb-dd.on{display:block;animation:nbDd .18s cubic-bezier(.2,.8,.3,1)}' +
'@keyframes nbDd{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}' +
'.ddi{display:flex;align-items:center;gap:10px;padding:10px 13px;cursor:pointer;font-size:calc(var(--fs) - 1px);border-left:2px solid transparent}' +
'.ddi img{width:16px;height:16px;border-radius:4px;flex:0 0 auto}' +
'.ddi .t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
'.ddi .s{color:var(--dm);font-size:calc(var(--fs) - 3px);flex:0 0 auto}' +
'.ddi:hover,.ddi.act{background:'+rgba(a,.16)+';border-left-color:var(--ac)}' +
'.ddi .eb{width:19px;height:19px;border-radius:6px;display:grid;place-items:center;font:800 10px/1 Inter,sans-serif;color:#fff;flex:0 0 auto}' +

'#nb-marks{flex:0 0 auto;display:flex;align-items:center;gap:4px;padding:6px 12px;background:'+rgba(t.sf,.5)+';border-bottom:1px solid var(--ln);overflow-x:auto;overflow-y:hidden}' +
'.nb-mark{display:inline-flex;align-items:center;gap:7px;padding:6px 11px;border-radius:9px;border:1px solid transparent;background:transparent;color:var(--dm);' +
'font:600 calc(var(--fs) - 1px)/1 Inter,sans-serif;cursor:pointer;white-space:nowrap;transition:.16s;position:relative;overflow:hidden;flex:0 0 auto}' +
'.nb-mark:hover{color:var(--tx);background:var(--sf2);border-color:var(--ln);transform:translateY(-1px)}' +
'.nb-mark svg{width:15px;height:15px;flex:0 0 auto}' +

'#nb-load{height:2px;flex:0 0 auto;position:relative;overflow:hidden;background:transparent}' +
'#nb-load.on{background:var(--ln)}' +
'#nb-load.on i{position:absolute;top:0;bottom:0;left:-42%;width:42%;background:linear-gradient(90deg,var(--ac),var(--ac2),var(--ac3));animation:nbLoad 1s ease-in-out infinite}' +
'@keyframes nbLoad{to{left:100%}}' +

'#nb-main{flex:1 1 auto;display:flex;min-height:0;position:relative}' +
'#nb-stage{flex:1 1 auto;position:relative;min-width:0;display:flex;align-items:center;justify-content:center;overflow:hidden;padding:12px}' +
'#nb-screen{display:block;border-radius:var(--r);background:#000;outline:none;touch-action:none;cursor:default;' +
'box-shadow:0 0 var(--glow) calc(var(--glow)/3) '+rgba(a,.3)+',0 22px 60px rgba(0,0,0,.66);transition:box-shadow .3s}' +
'#nb-screen.hot{box-shadow:0 0 calc(var(--glow) + 10px) calc(var(--glow)/2) '+rgba(a,.46)+',0 22px 60px rgba(0,0,0,.66)}' +
'#nb-hud{position:absolute;left:16px;bottom:16px;z-index:6;display:flex;gap:6px;flex-wrap:wrap;max-width:72%;pointer-events:none}' +
'.nb-key{padding:6px 11px;border-radius:9px;border:1px solid '+rgba(a,.55)+';background:'+rgba(t.sf,.94)+';' +
'font:700 12px/1 ui-monospace,Menlo,monospace;box-shadow:0 6px 18px rgba(0,0,0,.45),0 0 14px '+rgba(a,.28)+';animation:nbKey 1.35s cubic-bezier(.2,.8,.3,1) forwards}' +
'@keyframes nbKey{0%{opacity:0;transform:translateY(10px) scale(.8)}12%{opacity:1;transform:none}72%{opacity:1}100%{opacity:0;transform:translateY(-8px)}}' +

'#nb-panel{flex:0 0 322px;max-width:88vw;background:linear-gradient(180deg,var(--sf),'+rgba(t.bg,.9)+');border-left:1px solid var(--ln);overflow-y:auto;' +
'padding:var(--pad);display:none;flex-direction:column;gap:var(--gap)}' +
'#nb-panel.on{display:flex;animation:nbPanel .3s cubic-bezier(.2,.8,.3,1)}' +
'@keyframes nbPanel{from{opacity:0;transform:translateX(22px)}to{opacity:1;transform:none}}' +
'.grp{border:1px solid var(--ln);border-radius:calc(var(--r) + 2px);padding:var(--pad);background:linear-gradient(160deg,var(--sf2),'+rgba(t.sf,.5)+');transition:border-color .2s,box-shadow .2s}' +
'.grp:hover{border-color:'+rgba(a,.42)+';box-shadow:0 8px 24px rgba(0,0,0,.28)}' +
'.grp>h4{margin:0 0 9px;font:700 10.5px/1.2 Unbounded,Inter,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--ac);display:flex;align-items:center;gap:8px}' +
'.grp>h4:after{content:"";flex:1;height:1px;background:linear-gradient(90deg,var(--ln),transparent)}' +
'.row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:8px 0;font-size:var(--fs)}' +
'.row label{color:var(--dm);flex:1;min-width:0}' +
'.row output{color:var(--tx);font-variant-numeric:tabular-nums;font-weight:700;min-width:48px;text-align:right;font-family:ui-monospace,Menlo,monospace}' +
'.ctl{width:100%;accent-color:var(--ac);background:transparent;cursor:pointer}' +
'input[type=range].ctl{height:22px}' +
'input[type=range].ctl::-webkit-slider-thumb{transition:transform .15s}' +
'input[type=range].ctl:hover::-webkit-slider-thumb{transform:scale(1.22)}' +
'select.ctl,input[type=text].ctl{padding:9px 11px;border-radius:calc(var(--r) - 2px);border:1px solid var(--ln);background:var(--bg);color:var(--tx);font:500 var(--fs)/1.2 Inter,sans-serif;transition:.18s}' +
'select.ctl:hover,input[type=text].ctl:hover{border-color:'+rgba(a,.6)+'}' +
'select.ctl:focus,input[type=text].ctl:focus{outline:none;border-color:var(--ac);box-shadow:0 0 0 3px '+rgba(a,.18)+'}' +
'input[type=color].ctl{height:34px;padding:2px;border:1px solid var(--ln);border-radius:10px;background:var(--bg)}' +
'input[type=checkbox].ctl{width:18px;height:18px}' +
'.ctl:disabled{cursor:not-allowed;opacity:.5}' +
'.tag{font:700 9px/1 Inter,sans-serif;letter-spacing:.1em;padding:3px 7px;border-radius:99px;text-transform:uppercase}' +
'.tag.pro{background:'+rgba(WARN,.14)+';color:var(--warn);border:1px solid '+rgba(WARN,.4)+'}' +
'.tag.free{background:'+rgba(OK,.14)+';color:var(--ok);border:1px solid '+rgba(OK,.4)+'}' +
'.hint{margin-top:8px;font-size:calc(var(--fs) - 3px);color:var(--dm);line-height:1.55}' +
'.hint b{color:var(--tx)}' +
'.acts{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px}' +
'.acts .nb-btn{padding:9px 6px;font-size:calc(var(--fs) - 1px)}' +

'#nb-quick{flex:0 0 auto;display:none;align-items:center;gap:10px;padding:8px 12px;border-top:1px solid var(--ln);background:linear-gradient(180deg,var(--sf),var(--bg));overflow-x:auto;overflow-y:hidden}' +
'.q{display:flex;align-items:center;gap:7px;flex:0 0 auto;padding:5px 10px;border-radius:99px;border:1px solid var(--ln);background:var(--sf2)}' +
'.q b{font:700 9.5px/1 Inter,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--dm);white-space:nowrap}' +
'.q input[type=range]{width:82px;accent-color:var(--ac)}' +
'.q select{background:var(--bg);border:1px solid var(--ln);color:var(--tx);border-radius:8px;padding:4px 6px;font:600 11px/1 Inter,sans-serif}' +
'.q output{font:700 11px/1 ui-monospace,monospace;color:var(--ac);min-width:30px;text-align:right}' +
'.q .nb-btn{padding:6px 10px;font-size:11px}' +

'#nb-strip{flex:0 0 auto;display:none;align-items:center;gap:8px;padding:8px 12px;border-top:1px solid var(--ln);background:linear-gradient(180deg,var(--sf2),var(--bg))}' +
'#nb-strip.on{display:flex;animation:nbPanel .24s cubic-bezier(.2,.8,.3,1)}' +
'#nb-strip .lbl{font:700 9.5px/1 Inter,sans-serif;letter-spacing:.12em;color:var(--ac);text-transform:uppercase;flex:0 0 auto;display:flex;align-items:center;gap:6px}' +
'#nb-strip .lbl i{width:7px;height:7px;border-radius:50%;background:var(--ac);box-shadow:0 0 9px var(--ac);animation:nbPulse 1.4s infinite}' +
'#nb-kwrap{flex:1;position:relative;display:flex;align-items:center;height:40px;border-radius:99px;border:1px solid var(--ac);background:var(--bg);padding:0 14px;box-shadow:0 0 0 3px '+rgba(a,.15)+'}' +
'#nb-kbd{flex:1;min-width:0;border:none;outline:none;background:transparent;color:var(--tx);font:500 var(--fs)/1 Inter,sans-serif;user-select:text;-webkit-user-select:text;caret-color:var(--ac)}' +
'#nb-kwrap:after{content:"";width:2px;height:16px;background:var(--ac);border-radius:2px;animation:nbCaret 1.1s steps(1) infinite;flex:0 0 auto}' +
'@keyframes nbCaret{50%{opacity:0}}' +

'#nb-status{flex:0 0 auto;display:flex;align-items:center;gap:8px;padding:7px 12px;border-top:1px solid var(--ln);background:'+rgba(t.sf,.86)+';' +
'font:600 calc(var(--fs) - 2px)/1 ui-monospace,Menlo,monospace;color:var(--dm);flex-wrap:wrap}' +
'.chip{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:99px;border:1px solid var(--ln);background:var(--bg);transition:.2s;white-space:nowrap}' +
'.chip:hover{border-color:'+rgba(a,.5)+';color:var(--tx)}' +
'.chip i{width:6px;height:6px;border-radius:50%;background:var(--ok);box-shadow:0 0 8px var(--ok);display:block;animation:nbPulse 2.2s infinite}' +
'.chip.live{color:var(--ok);border-color:'+rgba(OK,.42)+'}' +
'.chip.plan{color:var(--ac);border-color:'+rgba(a,.5)+'}' +
'.chip.good{color:var(--ok)}.chip.mid{color:var(--warn)}.chip.bad{color:var(--bad)}' +
'#nb-status .sp{flex:1}' +
'#nb-status .dim{opacity:.6}' +

'#nb-ov{position:absolute;inset:0;z-index:8;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;' +
'background:linear-gradient(160deg,'+rgba(t.bg,.95)+','+rgba(t.sf,.97)+')}' +
'#nb-ov.off{display:none}' +
'#nb-ov .card{max-width:470px;animation:nbPanel .35s cubic-bezier(.2,.8,.3,1)}' +
'#nb-ov h3{margin:0 0 8px;font:700 21px/1.25 Unbounded,Inter,sans-serif}' +
'#nb-ov p{margin:0 0 16px;color:var(--dm);font-size:14px;line-height:1.6}' +
'#nb-ovspin{width:40px;height:40px;margin:0 auto 16px;border-radius:50%;border:3px solid var(--ln);border-top-color:var(--ac);animation:nbSpin 1s linear infinite}' +
'#nb-ovbtns{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}' +

'#nb-modal{position:fixed;inset:0;z-index:120;display:none;align-items:center;justify-content:center;background:rgba(3,6,10,.8);backdrop-filter:blur(7px)}' +
'#nb-modal.on{display:flex;animation:nbFade .2s ease}' +
'@keyframes nbFade{from{opacity:0}to{opacity:1}}' +
'#nb-modal .box{width:min(440px,calc(100vw - 32px));padding:26px;border-radius:calc(var(--r) + 6px);border:1px solid var(--ln);' +
'background:linear-gradient(170deg,var(--sf2),var(--bg));box-shadow:0 34px 90px rgba(0,0,0,.7);text-align:center;animation:nbPop .26s cubic-bezier(.2,.8,.3,1)}' +
'@keyframes nbPop{from{opacity:0;transform:scale(.94) translateY(8px)}to{opacity:1;transform:none}}' +
'#nb-modal h3{margin:0 0 8px;font:700 19px/1.3 Unbounded,Inter,sans-serif}' +
'#nb-modal p{margin:0 0 20px;color:var(--dm);font-size:13.5px;line-height:1.65}' +
'#nb-modal .row2{display:flex;gap:10px;justify-content:center}' +
'#nb-toast{position:fixed;left:50%;bottom:70px;transform:translateX(-50%) translateY(20px);z-index:140;padding:12px 19px;border-radius:99px;' +
'border:1px solid var(--ln);background:linear-gradient(160deg,var(--sf2),var(--sf));color:var(--tx);font:600 13px/1.3 Inter,sans-serif;' +
'opacity:0;pointer-events:none;transition:.25s cubic-bezier(.2,.8,.3,1);box-shadow:0 14px 38px rgba(0,0,0,.55);display:flex;align-items:center;gap:9px;max-width:calc(100vw - 30px)}' +
'#nb-toast.on{opacity:1;transform:translateX(-50%) translateY(0)}' +
'#nb-toast i{width:8px;height:8px;border-radius:50%;background:var(--ac);box-shadow:0 0 10px var(--ac);flex:0 0 auto}' +

'@media(max-width:1099px){#nb-panel{position:absolute;top:0;right:0;bottom:0;z-index:22;width:322px;box-shadow:-20px 0 54px rgba(0,0,0,.6)}#nb-quick{display:flex}}' +
'@media(max-width:700px){#nb-brand{display:none}#nb-tab{min-width:88px;max-width:160px}#nb-status .dim{display:none}#nb-bar{gap:6px;padding:8px}' +
'.nb-ico{width:32px;height:32px}#nb-timer{padding:6px 10px}#nb-marks{padding:5px 8px}}' +
'@media(prefers-reduced-motion:reduce){#nb *,#nb-modal *,#nb-toast{animation:none!important;transition:none!important}}';
    var g = document.querySelector('#nb-bg .grid');
    if (g) g.style.opacity = prefs.grid ? '.5' : '0';
  }

  /* ---------- каркас ---------- */
  Array.prototype.slice.call(document.body.children).forEach(function (n) {
    var tag = n.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || n.id === 'nx-info-btn' || n.id === 'nx-info-sc') return;
    n.style.display = 'none';
    n.setAttribute('aria-hidden', 'true');
  });

  var root = document.createElement('div');
  root.id = 'nb';
  root.innerHTML =
    '<div id="nb-bg" aria-hidden="true"><span class="orb o1"></span><span class="orb o2"></span><span class="orb o3"></span><span class="grid"></span><span class="vig"></span></div>' +
    '<div id="nb-tabs">' +
      '<span class="nb-dots"><i></i><i></i><i></i></span>' +
      '<span id="nb-brand"><b>NEX</b>US</span>' +
      '<div id="nb-tab"><img id="nb-fav" alt="" width="16" height="16"><span id="nb-tabtitle">Новая вкладка</span><span id="nb-tabspin"></span></div>' +
      '<button id="nb-newtab" type="button" title="Новая вкладка">+</button>' +
      '<span class="nb-sp"></span>' +
      '<button id="nb-gear" type="button" title="Панель управления" aria-label="Панель управления"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33 1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82 1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></button>' +
    '</div>' +
    '<div id="nb-bar">' +
      '<button class="nb-btn nb-ico" id="nb-back" type="button" title="Назад">←</button>' +
      '<button class="nb-btn nb-ico" id="nb-fwd" type="button" title="Вперёд">→</button>' +
      '<button class="nb-btn nb-ico" id="nb-reload" type="button" title="Обновить">⟳</button>' +
      '<button class="nb-btn nb-ico" id="nb-home" type="button" title="Стартовая NEXUS">⌂</button>' +
      '<form id="nb-aform"><div id="nb-awrap">' +
        '<span id="nb-lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>' +
        '<input id="nb-addr" type="text" placeholder="Запрос в Google или адрес сайта" autocomplete="off" spellcheck="false" enterkeyhint="go">' +
        '<button type="button" id="nb-eng" title="Сменить поисковый движок">G</button>' +
        '<button class="nb-btn pri" id="nb-go" type="submit">Перейти</button>' +
      '</div><div id="nb-dd" role="listbox"></div></form>' +
      '<div id="nb-timer"><svg id="nb-ring" viewBox="0 0 24 24"><circle class="bgc" cx="12" cy="12" r="10"></circle><circle class="fgc" cx="12" cy="12" r="10" stroke-dasharray="62.83" stroke-dashoffset="0"></circle></svg><span id="nb-clock">--:--</span></div>' +
      '<button class="nb-btn nb-ico" id="nb-kbt" type="button" title="Экранная клавиатура">⌨</button>' +
      '<button class="nb-btn dgr" id="nb-end" type="button">Завершить</button>' +
    '</div>' +
    '<div id="nb-marks"></div>' +
    '<div id="nb-load"><i></i></div>' +
    '<div id="nb-main"><div id="nb-stage">' +
      '<canvas id="nb-screen" width="1280" height="800" tabindex="0" aria-label="Экран удалённого браузера"></canvas>' +
      '<div id="nb-hud" aria-hidden="true"></div>' +
      '<div id="nb-ov"><div class="card"><div id="nb-ovspin"></div><h3 id="nb-ovtitle">Подключаюсь к сессии</h3><p id="nb-ovtext">Запускаю Chromium и получаю первый кадр потока.</p>' +
        '<div id="nb-ovbtns" style="display:none"><button class="nb-btn pri" id="nb-ovnew" type="button">Новая сессия</button><button class="nb-btn" id="nb-ovhome" type="button">На главную</button></div></div></div>' +
    '</div><aside id="nb-panel" aria-label="Панель управления"></aside></div>' +
    '<div id="nb-quick"></div>' +
    '<div id="nb-strip"><span class="lbl"><i></i>Ввод → браузер</span>' +
      '<div id="nb-kwrap"><input id="nb-kbd" type="text" placeholder="Печатайте — символы уходят в браузер" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send"></div>' +
      '<button class="nb-btn nb-ico" id="nb-kenter" type="button" title="Enter">⏎</button>' +
      '<button class="nb-btn nb-ico" id="nb-kbksp" type="button" title="Backspace">⌫</button>' +
      '<button class="nb-btn nb-ico" id="nb-kesc" type="button" title="Esc">Esc</button>' +
      '<button class="nb-btn nb-ico" id="nb-kclose" type="button" title="Закрыть">✕</button>' +
    '</div>' +
    '<div id="nb-status">' +
      '<span class="chip live"><i></i>LIVE</span>' +
      '<span class="chip" id="nb-c-node">узел…</span>' +
      '<span class="chip plan" id="nb-c-plan">free</span>' +
      '<span class="chip" id="nb-c-eng">Chromium</span>' +
      '<span class="chip" id="nb-c-res">1280×800</span>' +
      '<span class="sp"></span>' +
      '<span class="chip" id="nb-c-mb">0.0 MB</span>' +
      '<span class="chip" id="nb-c-net">— ms</span>' +
      '<span class="chip" id="nb-c-frame">кадр — ms</span>' +
      '<span class="chip" id="nb-c-fps">— fps</span>' +
      '<span class="sp"></span>' +
      '<span class="dim">данные сессии уничтожаются при завершении</span>' +
    '</div>';
  document.body.appendChild(root);

  var toastEl = document.createElement('div');
  toastEl.id = 'nb-toast';
  toastEl.innerHTML = '<i></i><span id="nb-toastt"></span>';
  document.body.appendChild(toastEl);

  var modal = document.createElement('div');
  modal.id = 'nb-modal';
  modal.innerHTML = '<div class="box"><h3 id="nb-mtitle"></h3><p id="nb-mtext"></p><div class="row2"><button class="nb-btn dgr" id="nb-myes" type="button"></button><button class="nb-btn" id="nb-mno" type="button">Отмена</button></div></div>';
  document.body.appendChild(modal);

  paint();

  function $(id){ return document.getElementById(id); }
  var canvas = $('nb-screen'), ctx = canvas.getContext('2d', { alpha:false }), stage = $('nb-stage');
  var panel = $('nb-panel'), quick = $('nb-quick');

  /* ---------- закладки ---------- */
  $('nb-marks').innerHTML = MARKS.map(function (m, i) {
    return '<button class="nb-mark" type="button" data-m="' + i + '"><span style="color:' + m.c + ';display:grid;place-items:center">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true">' + m.svg + '</svg></span>' + esc(m.n) + '</button>';
  }).join('');
  $('nb-marks').addEventListener('click', function (e) {
    var b = e.target.closest('.nb-mark');
    if (b) navigate(MARKS[+b.dataset.m].u);
  });

  /* ---------- UI helpers ---------- */
  var toastT = 0;
  function toast(msg){
    $('nb-toastt').textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(function(){ toastEl.classList.remove('on'); }, 2300);
  }
  function overlay(title, text, btns, spin){
    $('nb-ovtitle').textContent = title;
    $('nb-ovtext').textContent = text;
    $('nb-ovspin').style.display = spin === false ? 'none' : 'block';
    $('nb-ovbtns').style.display = btns ? 'flex' : 'none';
    $('nb-ov').classList.remove('off');
  }
  function hideOverlay(){ $('nb-ov').classList.add('off'); }
  var loadT = 0;
  function setLoading(on){
    $('nb-load').classList.toggle('on', !!on);
    $('nb-tab').classList.toggle('load', !!on);
    clearTimeout(loadT);
    if (on) loadT = setTimeout(function(){ setLoading(false); }, 3200);
  }
  function hud(label){
    var h = $('nb-hud');
    var c = document.createElement('span');
    c.className = 'nb-key'; c.textContent = label;
    h.appendChild(c);
    while (h.children.length > 6) h.removeChild(h.firstChild);
    setTimeout(function(){ if (c.parentNode) c.parentNode.removeChild(c); }, 1400);
  }
  document.addEventListener('pointerdown', function (e) {
    var b = e.target.closest && e.target.closest('.nb-btn,.nb-mark,#nb-newtab,#nb-gear,#nb-eng');
    if (!b || b.disabled || RM) return;
    var r = b.getBoundingClientRect(), sz = Math.max(r.width, r.height);
    var rip = document.createElement('span');
    rip.className = 'nb-rip';
    rip.style.width = rip.style.height = sz + 'px';
    rip.style.left = (e.clientX - r.left - sz/2) + 'px';
    rip.style.top = (e.clientY - r.top - sz/2) + 'px';
    b.appendChild(rip);
    setTimeout(function(){ if (rip.parentNode) rip.parentNode.removeChild(rip); }, 560);
  }, { passive:true });

  var mCb = null, mLast = null;
  function ask(title, text, yes, cb){
    $('nb-mtitle').textContent = title;
    $('nb-mtext').textContent = text;
    $('nb-myes').textContent = yes;
    mCb = cb; mLast = document.activeElement;
    modal.classList.add('on');
    $('nb-mno').focus();
  }
  function closeModal(){
    modal.classList.remove('on'); mCb = null;
    if (mLast && mLast.focus) try { mLast.focus(); } catch(e){}
  }
  $('nb-myes').addEventListener('click', function(){ var cb = mCb; closeModal(); if (cb) cb(); });
  $('nb-mno').addEventListener('click', closeModal);
  modal.addEventListener('click', function(e){ if (e.target === modal) closeModal(); });

  /* ---------- состояние ---------- */
  var dead = false, switching = false, hoverOK = true;
  var state = { perks:{ customization:false, theme:true, proxy:false, serverChoice:false }, plan:'free', settings:{},
                resolutions:[[1280,800]], total:0, node:null, nodes:[], startUrl:'', fpsMin:10, fpsMax:25,
                idleTimeoutSec:0, version:'' };
  var endsAt = 0, startedAt = Date.now(), lastUrl = '', seq = 0, firstFrame = false;
  var pumpT = 0, statT = 0, clockT = 0, fpsT = 0, netT = 0;
  var bytes = 0, frames = 0, fpsMark = NOW(), fails = 0;

  /* ---------- API ---------- */
  function api(path, method, body, ms){
    var h = { 'x-nexus-origin': location.origin };
    if (token) h['x-nexus-session-token'] = token;
    if (body !== undefined) h['content-type'] = 'application/json';
    var o = { method: method || 'GET', headers: h, credentials:'same-origin', cache:'no-store' };
    if (body !== undefined) o.body = JSON.stringify(body);
    var timer = 0;
    if (window.AbortController) {
      var ac = new AbortController();
      o.signal = ac.signal;
      timer = setTimeout(function(){ ac.abort(); }, ms || 15000);
    }
    return fetch('/api/session/' + sid + path, o).then(function (r) {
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
  function stopLoops(){ clearTimeout(pumpT); clearInterval(statT); clearInterval(clockT); clearInterval(fpsT); clearInterval(netT); }
  function kill(msg){
    if (dead) return;
    dead = true; stopLoops(); setLoading(false);
    ctx.fillStyle = '#000'; ctx.fillRect(0,0,canvas.width,canvas.height);
    try { sessionStorage.removeItem('nx_sid'); sessionStorage.removeItem('nx_tok'); } catch(e){}
    overlay('Сессия завершена', msg + ' Все данные сессии уничтожены без возможности восстановления.', true, false);
    $('nb-end').disabled = true;
    var e2 = $('nb-p-end'); if (e2) e2.disabled = true;
    canvas.classList.remove('hot');
  }

  /* ---------- завершение ---------- */
  function doEnd(){
    if (dead) return;
    overlay('Завершаю сессию', 'Закрываю браузер и уничтожаю данные сессии…', false, true);
    var fin = function(){ kill('Сессия закрыта по вашему запросу.'); };
    api('', 'DELETE', undefined, 9000).then(fin).catch(fin);
  }
  function askEnd(){
    if (dead) return;
    ask('Завершить сессию?', 'Браузер закроется, а все данные сессии — cookie, кеш, история и формы — будут уничтожены без возможности восстановления.', 'Да, завершить', doEnd);
  }
  $('nb-end').addEventListener('click', askEnd);

  function createSession(nodeId){
    overlay('Создаю новую сессию', 'Ищу свободный узел и запускаю Chromium…', false, true);
    var s = { width: state.settings.width || 1280, height: state.settings.height || 800, quality: prefs.quality, fps: prefs.fps };
    if (state.perks.proxy && prefs.proxy) s.proxy = prefs.proxy;
    if (state.perks.customization && state.settings.userAgent) s.userAgent = state.settings.userAgent;
    var p = { settings: s };
    if (nodeId) p.nodeId = nodeId;
    fetch('/api/session', { method:'POST', credentials:'same-origin',
      headers:{ 'content-type':'application/json', 'x-nexus-origin':location.origin }, body: JSON.stringify(p) })
      .then(function(r){ return r.json().then(function(d){ if (!r.ok) throw new Error(d.error || ('HTTP '+r.status)); return d; }); })
      .then(function(d){ location.assign(d.shellUrl || d.url); })
      .catch(function(e){ overlay('Не удалось создать сессию', e.message || 'Попробуйте ещё раз.', true, false); });
  }
  $('nb-ovnew').addEventListener('click', function(){ createSession(); });
  $('nb-ovhome').addEventListener('click', function(){ location.assign('/'); });
  function switchNode(id){
    switching = true;
    overlay('Переключаю сервер', 'Завершаю текущую сессию и запускаю новую на выбранном узле…', false, true);
    api('', 'DELETE', undefined, 9000).catch(function(){}).then(function(){
      return fetch('/api/session', { method:'POST', credentials:'same-origin',
        headers:{ 'content-type':'application/json', 'x-nexus-origin':location.origin },
        body: JSON.stringify({ nodeId:id, settings:{ width:state.settings.width, height:state.settings.height, quality:prefs.quality, fps:prefs.fps, proxy:prefs.proxy || undefined, userAgent:state.settings.userAgent || undefined } }) });
    }).then(function(r){ return r.json().then(function(d){ if (!r.ok) throw new Error(d.error || ('HTTP '+r.status)); return d; }); })
      .then(function(d){ location.assign(d.shellUrl || d.url); })
      .catch(function(e){ switching = false; hideOverlay(); toast('Не удалось переключить: ' + e.message); });
  }

  /* ---------- размер кадра ---------- */
  function fit(){
    var sw = stage.clientWidth - 24, sh = stage.clientHeight - 24;
    if (sw <= 0 || sh <= 0 || !canvas.width) return;
    var base = prefs.fit === 'cover' ? Math.max(sw/canvas.width, sh/canvas.height) : Math.min(sw/canvas.width, sh/canvas.height);
    var s = Math.max(0.05, base * (prefs.zoom/100));
    canvas.style.width = Math.round(canvas.width * s) + 'px';
    canvas.style.height = Math.round(canvas.height * s) + 'px';
  }
  if (window.ResizeObserver) new ResizeObserver(fit).observe(stage);
  window.addEventListener('resize', fit);

  /* ---------- канал ввода: один запрос за раз, склейка ---------- */
  var Q = { nav:null, clicks:[], keys:[], text:'', wheel:null, move:null };
  var qBusy = false;
  function enqueue(kind, val){
    if (dead || switching) return;
    if (kind === 'nav') { Q.nav = val; Q.clicks.length = 0; Q.keys.length = 0; Q.text = ''; Q.wheel = null; Q.move = null; }
    else if (kind === 'click') { if (Q.clicks.length < 5) Q.clicks.push(val); }
    else if (kind === 'key') { if (Q.keys.length < 10) Q.keys.push(val); }
    else if (kind === 'text') { Q.text = (Q.text + val).slice(-400); }
    else if (kind === 'wheel') {
      if (Q.wheel) { Q.wheel.delta_x += val.delta_x; Q.wheel.delta_y += val.delta_y; Q.wheel.x = val.x; Q.wheel.y = val.y; }
      else Q.wheel = val;
      Q.wheel.delta_x = cl(Q.wheel.delta_x, -2400, 2400);
      Q.wheel.delta_y = cl(Q.wheel.delta_y, -2400, 2400);
    }
    else if (kind === 'move') { Q.move = val; }
    qPump();
  }
  function qNext(){
    if (Q.nav) { var n = Q.nav; Q.nav = null; return n; }
    if (Q.clicks.length) return Q.clicks.shift();
    if (Q.keys.length) return Q.keys.shift();
    if (Q.text) { var t = Q.text; Q.text = ''; return { action:'type', text:t }; }
    if (Q.wheel) { var w = Q.wheel; Q.wheel = null; return { action:'wheel', delta_x:Math.round(w.delta_x), delta_y:Math.round(w.delta_y), x:w.x, y:w.y }; }
    if (Q.move) { var m = Q.move; Q.move = null; return { action:'move', x:m.x, y:m.y }; }
    return null;
  }
  function qPump(){
    if (qBusy || dead || switching) return;
    var payload = qNext();
    if (!payload) return;
    qBusy = true;
    api('/input', 'POST', payload, 12000).then(function(){
      if (payload.action === 'navigate') setLoading(false);
    }).catch(function(e){
      if (e && /Unknown|Неизвестная|400/i.test(e.message || '') && payload.action === 'move') hoverOK = false;
      setLoading(false);
    }).then(function(){
      qBusy = false;
      if (!dead && !switching) qPump();
    });
  }
  function navigate(url){
    setLoading(true);
    enqueue('nav', { action:'navigate', url:url });
    canvas.focus();
  }
  function goHome(){ navigate(state.startUrl || (location.origin + '/start.html')); }
  var KEYMAP = { Enter:'⏎', Backspace:'⌫', Tab:'⇥', Escape:'Esc', ' ':'Space', ArrowUp:'↑', ArrowDown:'↓', ArrowLeft:'←', ArrowRight:'→', PageUp:'PgUp', PageDown:'PgDn', Delete:'Del' };
  function sendKey(key, mods){
    mods = mods || {};
    hud((mods.ctrl?'Ctrl+':'') + (mods.alt?'Alt+':'') + (mods.shift?'⇧+':'') + (KEYMAP[key] || key));
    enqueue('key', { action:'key', key:key, ctrl:!!mods.ctrl, shift:!!mods.shift, alt:!!mods.alt, meta:!!mods.meta });
  }

  /* ---------- колесо: работает всегда, склейка ---------- */
  function remoteScale(){
    var r = canvas.getBoundingClientRect();
    return r.width ? canvas.width / r.width : 1;
  }
  root.addEventListener('wheel', function (e) {
    if (dead || switching) return;
    if (e.target.closest && e.target.closest('#nb-panel,#nb-quick,#nb-dd,#nb-marks')) return;
    e.preventDefault();
    var mul = e.deltaMode === 1 ? 16 : (e.deltaMode === 2 ? stage.clientHeight : 1);
    var k = remoteScale();
    var r = canvas.getBoundingClientRect();
    var x = cl((e.clientX - r.left) * k, 0, canvas.width);
    var y = cl((e.clientY - r.top) * k, 0, canvas.height);
    enqueue('wheel', { delta_x: e.deltaX * mul * k, delta_y: e.deltaY * mul * k, x: Math.round(x), y: Math.round(y) });
  }, { passive:false });

  /* ---------- указатель: hover, клик, тач-скролл ---------- */
  var down = null, dragged = false, longT = 0, last = null, hoverT = 0, hoverPend = null;
  function pt(e){
    var r = canvas.getBoundingClientRect();
    return { x: Math.round(cl((e.clientX - r.left) * canvas.width / r.width, 0, canvas.width)),
             y: Math.round(cl((e.clientY - r.top) * canvas.height / r.height, 0, canvas.height)) };
  }
  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    canvas.focus();
    try { canvas.setPointerCapture(e.pointerId); } catch(err){}
    down = { x:e.clientX, y:e.clientY, type:e.pointerType };
    last = { x:e.clientX, y:e.clientY };
    dragged = false;
    clearTimeout(longT);
    var p = pt(e);
    if (e.pointerType === 'mouse') {
      enqueue('click', { action:'click', x:p.x, y:p.y, button: e.button === 2 ? 'right' : 'left' });
    } else {
      longT = setTimeout(function(){
        if (down && !dragged) {
          enqueue('click', { action:'click', x:p.x, y:p.y, button:'right' });
          hud('ПКМ');
          try { if (navigator.vibrate) navigator.vibrate(22); } catch(err){}
          down = null;
        }
      }, 520);
    }
  });
  canvas.addEventListener('pointermove', function (e) {
    var p = pt(e);
    if (!down) {
      if (e.pointerType === 'mouse' && hoverOK) {
        hoverPend = p;
        if (!hoverT) hoverT = setTimeout(function(){
          hoverT = 0;
          if (hoverPend && !dead && !switching) enqueue('move', hoverPend);
          hoverPend = null;
        }, 55);
      }
      return;
    }
    if (down.type === 'mouse') return;
    var dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!dragged && Math.abs(dx) + Math.abs(dy) > 8) { dragged = true; clearTimeout(longT); }
    if (dragged && last) {
      var k = remoteScale();
      enqueue('wheel', { delta_x:(last.x - e.clientX) * k * 1.9, delta_y:(last.y - e.clientY) * k * 1.9, x:p.x, y:p.y });
      last = { x:e.clientX, y:e.clientY };
    }
  });
  function up(e){
    clearTimeout(longT);
    if (down && down.type !== 'mouse' && !dragged) {
      var p = pt(e);
      enqueue('click', { action:'click', x:p.x, y:p.y, button:'left' });
    }
    down = null; dragged = false; last = null;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', function(){ clearTimeout(longT); down = null; dragged = false; last = null; });
  canvas.addEventListener('contextmenu', function(e){ e.preventDefault(); });
  canvas.addEventListener('pointerenter', function(){ canvas.classList.add('hot'); });
  canvas.addEventListener('pointerleave', function(){ canvas.classList.remove('hot'); });

  /* ---------- клавиатура ---------- */
  window.addEventListener('keydown', function (e) {
    if (modal.classList.contains('on')) { if (e.key === 'Escape') { e.preventDefault(); closeModal(); } return; }
    if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'l') { e.preventDefault(); $('nb-addr').focus(); return; }
    if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'h') { e.preventDefault(); goHome(); return; }
    if (e.key === 'F5' || (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'r')) { e.preventDefault(); setLoading(true); sendKey('F5'); return; }
    var inUI = e.target && e.target.closest && e.target.closest('#nb input,#nb select,#nb textarea');
    if (inUI) { if (e.key === 'Escape') { e.target.blur(); canvas.focus(); } return; }
    if (dead || switching) return;
    if (['Control','Shift','Alt','Meta'].indexOf(e.key) !== -1) return;
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
      e.preventDefault();
      hud(e.key === ' ' ? 'Space' : e.key);
      enqueue('text', e.key);
      return;
    }
    var sp = ['Enter','Backspace','Tab','Escape','Delete','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'];
    if (sp.indexOf(e.key) !== -1 || e.ctrlKey || e.altKey || e.metaKey) {
      e.preventDefault();
      sendKey(e.key, { ctrl:e.ctrlKey, shift:e.shiftKey, alt:e.altKey, meta:e.metaKey });
    }
  });
  var strip = $('nb-strip'), kbd = $('nb-kbd');
  function stripToggle(on){
    strip.classList.toggle('on', on);
    $('nb-kbt').classList.toggle('on', on);
    if (on) setTimeout(function(){ kbd.focus(); }, 60);
    else { kbd.blur(); canvas.focus(); }
    setTimeout(fit, 90);
  }
  $('nb-kbt').addEventListener('click', function(){ stripToggle(!strip.classList.contains('on')); });
  $('nb-kclose').addEventListener('click', function(){ stripToggle(false); });
  kbd.addEventListener('input', function(){
    var v = kbd.value;
    if (v) { enqueue('text', v); hud('⌨ ' + trunc(v, 12)); kbd.value = ''; }
  });
  kbd.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); sendKey('Enter'); }
    else if (e.key === 'Backspace') { e.preventDefault(); sendKey('Backspace'); }
    else if (e.key === 'Tab') { e.preventDefault(); sendKey('Tab'); }
    else if (e.key === 'Escape') { e.preventDefault(); stripToggle(false); }
    else if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'].indexOf(e.key) !== -1) { e.preventDefault(); sendKey(e.key); }
  });
  $('nb-kenter').addEventListener('click', function(){ sendKey('Enter'); kbd.focus(); });
  $('nb-kbksp').addEventListener('click', function(){ sendKey('Backspace'); kbd.focus(); });
  $('nb-kesc').addEventListener('click', function(){ sendKey('Escape'); kbd.focus(); });

  $('nb-back').addEventListener('click', function(){ sendKey('ArrowLeft', { alt:true }); });
  $('nb-fwd').addEventListener('click', function(){ sendKey('ArrowRight', { alt:true }); });
  $('nb-reload').addEventListener('click', function(){ setLoading(true); sendKey('F5'); });
  $('nb-home').addEventListener('click', goHome);
  $('nb-newtab').addEventListener('click', goHome);

  /* ---------- адрес + подсказки ---------- */
  var dd = $('nb-dd'), ddItems = [], ddAct = -1;
  function histLoad(){ try { return JSON.parse(localStorage.getItem(LSH) || '[]'); } catch(e){ return []; } }
  function histPush(u){
    try {
      if (!/^https?:\/\//i.test(u) || u.indexOf(location.origin) === 0) return;
      var h = histLoad().filter(function(x){ return x.u !== u; });
      h.unshift({ u:u, t:Date.now() });
      localStorage.setItem(LSH, JSON.stringify(h.slice(0, 30)));
    } catch(e){}
  }
  function ddClose(){ dd.classList.remove('on'); ddItems = []; ddAct = -1; }
  function ddOpen(){
    var q = $('nb-addr').value.trim(), eng = ENGINES[prefs.engine], rows = [];
    if (q) rows.push({ t:'s', q:q });
    var ql = q.toLowerCase();
    histLoad().filter(function(x){ return !q || x.u.toLowerCase().indexOf(ql) !== -1; }).slice(0,6)
      .forEach(function(x){ rows.push({ t:'u', u:x.u }); });
    if (!rows.length) { ddClose(); return; }
    ddItems = rows; ddAct = -1;
    dd.innerHTML = rows.map(function (r, i) {
      if (r.t === 's') return '<div class="ddi" data-i="'+i+'"><span class="eb" style="background:'+eng.color+'">'+eng.label+'</span><span class="t">Искать в '+eng.name+': <b>'+esc(trunc(r.q,44))+'</b></span><span class="s">Enter</span></div>';
      var host = ''; try { host = new URL(r.u).hostname.replace(/^www\./,''); } catch(e){}
      return '<div class="ddi" data-i="'+i+'"><img src="https://www.google.com/s2/favicons?domain='+encodeURIComponent(host)+'&sz=32" alt=""><span class="t">'+esc(trunc(r.u.replace(/^https?:\/\//,''),50))+'</span><span class="s">'+esc(host)+'</span></div>';
    }).join('');
    dd.classList.add('on');
  }
  function ddGo(i){
    var r = ddItems[i]; if (!r) return;
    ddClose();
    navigate(r.t === 's' ? ENGINES[prefs.engine].url + encodeURIComponent(r.q) : r.u);
  }
  dd.addEventListener('pointerdown', function(e){ var it = e.target.closest('.ddi'); if (it) { e.preventDefault(); ddGo(+it.dataset.i); } });
  function ddMark(){
    Array.prototype.slice.call(dd.children).forEach(function(c,i){
      c.classList.toggle('act', i === ddAct);
      if (i === ddAct) c.scrollIntoView({ block:'nearest' });
    });
  }
  $('nb-addr').addEventListener('focus', function(){ this.select(); ddOpen(); });
  $('nb-addr').addEventListener('input', ddOpen);
  $('nb-addr').addEventListener('blur', function(){ setTimeout(ddClose, 150); });
  $('nb-addr').addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown' && ddItems.length) { e.preventDefault(); ddAct = (ddAct+1) % ddItems.length; ddMark(); }
    else if (e.key === 'ArrowUp' && ddItems.length) { e.preventDefault(); ddAct = (ddAct-1+ddItems.length) % ddItems.length; ddMark(); }
    else if (e.key === 'Escape') { ddClose(); this.blur(); canvas.focus(); }
    else if (e.key === 'Enter' && ddAct >= 0) { e.preventDefault(); ddGo(ddAct); }
  });
  $('nb-aform').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $('nb-addr').value.trim();
    if (!v) return;
    ddClose();
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(v) || /^[\w-]+(\.[\w-]+)+([\/?#].*)?$/.test(v)) navigate(v);
    else navigate(ENGINES[prefs.engine].url + encodeURIComponent(v));
  });
  function paintEng(){
    var b = $('nb-eng'), e = ENGINES[prefs.engine];
    b.textContent = e.label; b.style.background = e.color;
    b.title = 'Поиск: ' + e.name + ' — нажми, чтобы сменить';
    $('nb-addr').placeholder = 'Запрос в ' + e.name + ' или адрес сайта';
  }
  $('nb-eng').addEventListener('click', function(){
    prefs.engine = prefs.engine === 'google' ? 'ddg' : 'google';
    save(); paintEng(); toast('Поиск через ' + ENGINES[prefs.engine].name);
    if (document.activeElement === $('nb-addr')) ddOpen();
  });
  paintEng();

  function updateUrl(u){
    if (!u || u === lastUrl) return;
    lastUrl = u;
    var a = $('nb-addr');
    if (a && document.activeElement !== a) a.value = u;
    var https = u.indexOf('https://') === 0;
    $('nb-lock').classList.toggle('bad', !https);
    $('nb-lock').title = https ? 'Соединение защищено (HTTPS)' : 'Без шифрования (HTTP)';
    var title = 'Новая вкладка · NEXUS', fav = '';
    if (!(state.startUrl && u.indexOf(state.startUrl) === 0)) {
      try {
        var host = new URL(u).hostname.replace(/^www\./,'');
        title = host;
        fav = 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&sz=32';
      } catch(e){}
      histPush(u);
    }
    $('nb-tabtitle').textContent = title;
    var f = $('nb-fav');
    if (fav) { f.style.display = ''; f.src = fav; } else f.style.display = 'none';
  }

  /* ---------- поток кадров ---------- */
  var drawing = false, pending = null;
  function blob64(b){
    var bin = atob(b), n = bin.length, arr = new Uint8Array(n);
    for (var i = 0; i < n; i++) arr[i] = bin.charCodeAt(i);
    bytes += n;
    return new Blob([arr], { type:'image/jpeg' });
  }
  function draw(b64){
    if (drawing) { pending = b64; return Promise.resolve(); }
    drawing = true;
    var bl = blob64(b64);
    var fin = function(){ drawing = false; if (pending) { var p = pending; pending = null; draw(p); } };
    if (window.createImageBitmap) {
      return createImageBitmap(bl).then(function (bmp) {
        var rs = canvas.width !== bmp.width || canvas.height !== bmp.height;
        if (rs) { canvas.width = bmp.width; canvas.height = bmp.height; }
        ctx.drawImage(bmp, 0, 0); bmp.close(); frames++;
        if (rs) fit();
        if (!firstFrame) { firstFrame = true; hideOverlay(); }
        fin();
      }).catch(fin);
    }
    return new Promise(function (res) {
      var img = new Image(), u = URL.createObjectURL(bl);
      img.onload = function(){
        var rs = canvas.width !== img.naturalWidth || canvas.height !== img.naturalHeight;
        if (rs) { canvas.width = img.naturalWidth; canvas.height = img.naturalHeight; }
        ctx.drawImage(img, 0, 0); URL.revokeObjectURL(u); frames++;
        if (rs) fit();
        if (!firstFrame) { firstFrame = true; hideOverlay(); }
        fin(); res();
      };
      img.onerror = function(){ URL.revokeObjectURL(u); fin(); res(); };
      img.src = u;
    });
  }
  function pump(){
    if (dead || switching) return;
    if (document.hidden) { pumpT = setTimeout(pump, 800); return; }
    var t0 = NOW();
    api('/screenshot?since=' + seq + '&wait=500', 'GET', undefined, 12000).then(function (d) {
      fails = 0;
      if (d.seq) seq = d.seq;
      if (d.url) updateUrl(d.url);
      if (d.image) {
        var el = $('nb-c-frame');
        el.textContent = 'кадр ' + Math.round(NOW() - t0) + ' ms';
        var v = NOW() - t0;
        el.className = 'chip ' + (v < 220 ? 'good' : v < 600 ? 'mid' : 'bad');
        setLoading(false);
        return draw(d.image);
      }
      setLoading(false);
    }).catch(function (e) {
      if (dead || e.message === 'ended') return;
      fails++; setLoading(false);
      if (fails === 5) overlay('Переподключаюсь…', 'Связь с узлом прервалась. Пробую снова автоматически.', false, true);
      if (fails >= 5) return new Promise(function(r){ setTimeout(r, Math.min(2500, 350*fails)); });
    }).then(function () {
      if (dead || switching) return;
      if (fails === 0 && firstFrame) hideOverlay();
      var gap = Math.max(8, Math.round(1000 / prefs.fps) - (NOW() - t0));
      pumpT = setTimeout(pump, gap);
    });
  }
  fpsT = setInterval(function(){
    var now = NOW(), dt = (now - fpsMark)/1000;
    if (dt >= 0.9) {
      var v = frames/dt, el = $('nb-c-fps');
      el.textContent = v.toFixed(1) + ' fps';
      el.className = 'chip ' + (v >= prefs.fps*0.55 ? 'good' : v > 0.4 ? 'mid' : '');
      frames = 0; fpsMark = now;
      $('nb-c-mb').textContent = (bytes/1048576).toFixed(1) + ' MB';
    }
  }, 1000);
  function netPing(){
    if (dead) return;
    var t0 = NOW();
    fetch('/api/health', { cache:'no-store', credentials:'same-origin' }).then(function(){
      var v = Math.round(NOW() - t0), el = $('nb-c-net');
      el.textContent = v + ' ms';
      el.className = 'chip ' + (v < 180 ? 'good' : v < 400 ? 'mid' : 'bad');
    }).catch(function(){ $('nb-c-net').textContent = 'нет связи'; $('nb-c-net').className = 'chip bad'; });
  }

  /* ---------- панель управления ---------- */
  function buildPanel(){
    var pk = state.perks;
    var lock = '<span class="tag pro">pro</span>';
    var dC = pk.customization ? '' : ' disabled';
    var dP = pk.proxy ? '' : ' disabled';
    var dS = pk.serverChoice ? '' : ' disabled';
    var th = Object.keys(THEMES).map(function(k){ return '<option value="'+k+'"'+(prefs.theme===k?' selected':'')+'>'+k+'</option>'; }).join('');
    var rs = state.resolutions.map(function(r){
      return '<option value="'+r[0]+'x'+r[1]+'"'+((state.settings.width===r[0]&&state.settings.height===r[1])?' selected':'')+'>'+r[0]+'×'+r[1]+'</option>';
    }).join('');
    var ua = Object.keys(UA_LIST).map(function(k){
      return '<option value="'+esc(k)+'"'+((state.settings.userAgent||'')===k?' selected':'')+'>'+UA_LIST[k]+'</option>';
    }).join('');
    var nd = (state.nodes||[]).map(function(n){
      var m = n.online ? (n.busy ? ' · занят' : ' · свободен') : ' · офлайн';
      return '<option value="'+n.id+'"'+(state.node&&state.node.id===n.id?' selected':'')+'>'+esc(n.label)+' · '+(n.tier==='paid'?'Pro':'Free')+m+'</option>';
    }).join('') || '<option>загрузка…</option>';

    panel.innerHTML =
      '<div class="grp"><h4>Сессия</h4>' +
        '<div class="row"><label>Тариф</label><output>'+esc(state.plan)+'</output></div>' +
        '<div class="row"><label>Осталось</label><output id="nb-o-left">--:--</output></div>' +
        '<div class="row"><label>В работе</label><output id="nb-o-run">00:00</output></div>' +
        '<div class="row"><label>Простой до</label><output>'+Math.round((state.idleTimeoutSec||0)/60)+' мин</output></div>' +
        '<div class="row"><label>Узел</label><output id="nb-o-node">'+esc(state.node?state.node.label:'—')+'</output></div>' +
      '</div>' +
      '<div class="grp"><h4>Палитра <span class="tag free">free</span></h4>' +
        '<div class="row"><label>Тема</label></div><select class="ctl" id="nb-p-theme">'+th+'</select>' +
        '<div class="row"><label>Акцент</label><input type="color" class="ctl" id="nb-p-accent" value="'+(prefs.accent||THEMES[prefs.theme].ac)+'" style="width:84px;flex:0 0 auto"></div>' +
        '<div class="row"><label>Сетка фона</label><input type="checkbox" class="ctl" id="nb-p-grid" style="width:18px"'+(prefs.grid?' checked':'')+'></div>' +
      '</div>' +
      '<div class="grp"><h4>Кадр <span class="tag free">free</span></h4>' +
        '<div class="row"><label>Плавность</label><output id="nb-o-fps">'+prefs.fps+' fps</output></div>' +
        '<input type="range" class="ctl" id="nb-p-fps" min="'+state.fpsMin+'" max="'+state.fpsMax+'" step="1" value="'+prefs.fps+'">' +
        '<div class="row"><label>Качество</label><output id="nb-o-q">'+prefs.quality+'</output></div>' +
        '<input type="range" class="ctl" id="nb-p-q" min="30" max="90" step="5" value="'+prefs.quality+'">' +
        '<div class="row"><label>Масштаб</label><output id="nb-o-zoom">'+prefs.zoom+'%</output></div>' +
        '<input type="range" class="ctl" id="nb-p-zoom" min="60" max="170" step="5" value="'+prefs.zoom+'">' +
        '<div class="row"><label>Вписывание</label></div>' +
        '<select class="ctl" id="nb-p-fit"><option value="contain"'+(prefs.fit==='contain'?' selected':'')+'>Целиком</option><option value="cover"'+(prefs.fit==='cover'?' selected':'')+'>Заполнить</option></select>' +
      '</div>' +
      '<div class="grp"><h4>Оформление '+(pk.customization?'<span class="tag free">free</span>':lock)+'</h4>' +
        '<div class="row"><label>Скругление</label><output id="nb-o-r">'+prefs.radius+'px</output></div>' +
        '<input type="range" class="ctl" id="nb-p-radius" min="0" max="26" step="1" value="'+prefs.radius+'"'+dC+'>' +
        '<div class="row"><label>Плотность</label><output id="nb-o-d">'+prefs.density+'%</output></div>' +
        '<input type="range" class="ctl" id="nb-p-density" min="80" max="130" step="5" value="'+prefs.density+'"'+dC+'>' +
        '<div class="row"><label>Свечение</label><output id="nb-o-g">'+prefs.glow+'</output></div>' +
        '<input type="range" class="ctl" id="nb-p-glow" min="0" max="120" step="5" value="'+prefs.glow+'"'+dC+'>' +
      '</div>' +
      '<div class="grp"><h4>Браузер '+(pk.customization?'':lock)+'</h4>' +
        '<div class="row"><label>Разрешение</label></div><select class="ctl" id="nb-p-res"'+dC+'>'+rs+'</select>' +
        '<div class="row"><label>User-Agent</label></div><select class="ctl" id="nb-p-ua"'+dC+'>'+ua+'</select>' +
      '</div>' +
      '<div class="grp"><h4>Прокси '+(pk.proxy?'':lock)+'</h4>' +
        '<input type="text" class="ctl" id="nb-p-proxy" placeholder="host:port или host:port:логин:пароль" value="'+esc(prefs.proxy||'')+'"'+dP+'>' +
        '<div class="row" style="margin-top:8px"><button class="nb-btn pri" id="nb-p-pxon" type="button"'+dP+'>Применить</button><button class="nb-btn" id="nb-p-pxoff" type="button"'+dP+'>Без прокси</button></div>' +
        '<div class="row"><label>Статус</label><output id="nb-o-px">'+(state.settings.proxy?'включён':'выключен')+'</output></div>' +
      '</div>' +
      '<div class="grp"><h4>Сервер '+(pk.serverChoice?'':lock)+'</h4>' +
        '<select class="ctl" id="nb-p-node"'+dS+'>'+nd+'</select>' +
        '<div class="row" style="margin-top:8px"><button class="nb-btn pri" id="nb-p-ngo" type="button"'+dS+'>Переключить</button><button class="nb-btn" id="nb-p-nref" type="button">Обновить</button></div>' +
      '</div>' +
      '<div class="grp"><h4>Действия</h4>' +
        '<div class="acts"><button class="nb-btn" id="nb-p-reset" type="button">Сброс</button><button class="nb-btn" id="nb-p-rand" type="button">Случайно</button><button class="nb-btn" id="nb-p-exp" type="button">Экспорт</button></div>' +
        '<div class="row" style="margin-top:8px"><button class="nb-btn dgr" id="nb-p-end" type="button" style="width:100%">Завершить и уничтожить данные</button></div>' +
        '<div class="hint"><b>Управление:</b> колесо и перетаскивание — прокрутка · долгое нажатие — правый клик · Ctrl+L — адрес · Ctrl+H — домой · F5 — обновить.<br><b>Видео</b> воспроизводится без звука: аудиоканал в этой схеме не передаётся.</div>' +
      '</div>';
    if (dead) { var e2 = $('nb-p-end'); if (e2) e2.disabled = true; }
  }
  function buildQuick(){
    quick.innerHTML =
      '<span class="q"><b>fps</b><input type="range" id="nb-q-fps" min="'+state.fpsMin+'" max="'+state.fpsMax+'" step="1" value="'+prefs.fps+'"><output id="nb-qo-fps">'+prefs.fps+'</output></span>' +
      '<span class="q"><b>кач</b><input type="range" id="nb-q-q" min="30" max="90" step="5" value="'+prefs.quality+'"><output id="nb-qo-q">'+prefs.quality+'</output></span>' +
      '<span class="q"><b>масшт</b><input type="range" id="nb-q-zoom" min="60" max="170" step="5" value="'+prefs.zoom+'"><output id="nb-qo-zoom">'+prefs.zoom+'</output></span>' +
      '<span class="q"><b>свеч</b><input type="range" id="nb-q-glow" min="0" max="120" step="5" value="'+prefs.glow+'"><output id="nb-qo-glow">'+prefs.glow+'</output></span>' +
      '<span class="q"><b>тема</b><select id="nb-q-theme">'+Object.keys(THEMES).map(function(k){ return '<option value="'+k+'"'+(prefs.theme===k?' selected':'')+'>'+k+'</option>'; }).join('')+'</select></span>' +
      '<span class="q"><b>вид</b><select id="nb-q-fit"><option value="contain"'+(prefs.fit==='contain'?' selected':'')+'>целиком</option><option value="cover"'+(prefs.fit==='cover'?' selected':'')+'>заполнить</option></select></span>' +
      '<span class="q"><b>сетка</b><input type="checkbox" id="nb-q-grid"'+(prefs.grid?' checked':'')+'></span>' +
      '<span class="q"><button class="nb-btn" id="nb-q-reset" type="button">Сброс</button><button class="nb-btn" id="nb-q-rand" type="button">Случайно</button><button class="nb-btn" id="nb-q-exp" type="button">Экспорт</button></span>';
  }
  function applySet(patch, note){
    return api('/settings', 'POST', patch, 15000).then(function (d) {
      if (d.settings) state.settings = d.settings;
      if (note) toast(note);
      fit();
      return d;
    }).catch(function(e){ if (e.message !== 'ended') toast('Не применено: ' + e.message); });
  }
  function syncOut(){
    var m = { 'nb-o-fps':prefs.fps+' fps', 'nb-qo-fps':prefs.fps, 'nb-o-q':prefs.quality, 'nb-qo-q':prefs.quality,
              'nb-o-zoom':prefs.zoom+'%', 'nb-qo-zoom':prefs.zoom, 'nb-o-g':prefs.glow, 'nb-qo-glow':prefs.glow,
              'nb-o-r':prefs.radius+'px', 'nb-o-d':prefs.density+'%' };
    Object.keys(m).forEach(function(k){ var e = $(k); if (e) e.textContent = m[k]; });
    ['nb-p-fps','nb-q-fps'].forEach(function(k){ var e=$(k); if(e){ e.min=state.fpsMin; e.max=state.fpsMax; e.value=prefs.fps; } });
    ['nb-p-q','nb-q-q'].forEach(function(k){ var e=$(k); if(e) e.value=prefs.quality; });
    ['nb-p-zoom','nb-q-zoom'].forEach(function(k){ var e=$(k); if(e) e.value=prefs.zoom; });
    ['nb-p-glow','nb-q-glow'].forEach(function(k){ var e=$(k); if(e) e.value=prefs.glow; });
    ['nb-p-theme','nb-q-theme'].forEach(function(k){ var e=$(k); if(e) e.value=prefs.theme; });
    ['nb-p-fit','nb-q-fit'].forEach(function(k){ var e=$(k); if(e) e.value=prefs.fit; });
    ['nb-p-grid','nb-q-grid'].forEach(function(k){ var e=$(k); if(e) e.checked=!!prefs.grid; });
  }
  function doReset(){
    Object.keys(D).forEach(function(k){ if (k !== 'engine' && k !== 'panel') prefs[k] = D[k]; });
    prefs.fps = cl(D.fps, state.fpsMin, state.fpsMax);
    save(); paint(); buildPanel(); buildQuick(); fit();
    applySet({ quality:prefs.quality, fps:prefs.fps });
    toast('Настройки сброшены');
  }
  function doRandom(){
    var keys = Object.keys(THEMES);
    prefs.theme = keys[Math.floor(Math.random()*keys.length)];
    prefs.accent = '#' + Math.floor(Math.random()*0xffffff).toString(16).padStart(6,'0');
    prefs.radius = Math.floor(Math.random()*27);
    prefs.density = 80 + Math.floor(Math.random()*11)*5;
    prefs.glow = Math.floor(Math.random()*25)*5;
    prefs.grid = Math.random() > .4;
    prefs.zoom = 80 + Math.floor(Math.random()*9)*5;
    save(); paint(); buildPanel(); buildQuick(); fit();
    toast('Случайное оформление');
  }
  function doExport(){
    try {
      var blob = new Blob([JSON.stringify({ service:'NEXUS', plan:state.plan, node:state.node, settings:state.settings, ui:prefs }, null, 2)], { type:'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'nexus-settings.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1500);
      toast('Настройки сохранены в файл');
    } catch(e){ toast('Браузер не дал сохранить файл'); }
  }
  function onInput(e){
    var id = e.target.id, v = e.target.value;
    if (id === 'nb-p-accent') { prefs.accent = v; save(); paint(); }
    else if (id === 'nb-p-fps' || id === 'nb-q-fps') { prefs.fps = cl(v, state.fpsMin, state.fpsMax); save(); syncOut(); }
    else if (id === 'nb-p-q' || id === 'nb-q-q') { prefs.quality = cl(v,30,90); save(); syncOut(); }
    else if (id === 'nb-p-zoom' || id === 'nb-q-zoom') { prefs.zoom = cl(v,60,170); save(); syncOut(); fit(); }
    else if (id === 'nb-p-glow' || id === 'nb-q-glow') { prefs.glow = cl(v,0,120); save(); paint(); syncOut(); }
    else if (id === 'nb-p-radius') { prefs.radius = cl(v,0,26); save(); paint(); syncOut(); }
    else if (id === 'nb-p-density') { prefs.density = cl(v,80,130); save(); paint(); syncOut(); }
  }
  function onChange(e){
    var id = e.target.id, v = e.target.value;
    if (id === 'nb-p-theme' || id === 'nb-q-theme') { prefs.theme = v; prefs.accent = ''; save(); paint(); buildPanel(); buildQuick(); }
    else if (id === 'nb-p-grid' || id === 'nb-q-grid') { prefs.grid = e.target.checked; save(); paint(); syncOut(); }
    else if (id === 'nb-p-fit' || id === 'nb-q-fit') { prefs.fit = v; save(); paint(); syncOut(); fit(); }
    else if (id === 'nb-p-q' || id === 'nb-q-q') applySet({ quality:prefs.quality });
    else if (id === 'nb-p-fps' || id === 'nb-q-fps') applySet({ fps:prefs.fps }, 'Плавность: ' + prefs.fps + ' fps');
    else if (id === 'nb-p-res') { var wh = v.split('x'); applySet({ width:+wh[0], height:+wh[1] }, 'Разрешение применено'); }
    else if (id === 'nb-p-ua') applySet({ userAgent:v }, 'User-Agent применён');
  }
  function onClick(e){
    var b = e.target.closest('button'); if (!b || b.disabled) return;
    var id = b.id;
    if (id === 'nb-p-end') askEnd();
    else if (id === 'nb-p-reset' || id === 'nb-q-reset') doReset();
    else if (id === 'nb-p-rand' || id === 'nb-q-rand') doRandom();
    else if (id === 'nb-p-exp' || id === 'nb-q-exp') doExport();
    else if (id === 'nb-p-pxon') {
      prefs.proxy = $('nb-p-proxy').value.trim(); save();
      if (!prefs.proxy) { toast('Укажите прокси'); return; }
      applySet({ proxy:prefs.proxy }, 'Прокси применён').then(function(){ var o=$('nb-o-px'); if(o) o.textContent = state.settings.proxy?'включён':'выключен'; });
    }
    else if (id === 'nb-p-pxoff') {
      prefs.proxy = ''; save(); $('nb-p-proxy').value = '';
      applySet({ proxy:'' }, 'Прокси отключён').then(function(){ var o=$('nb-o-px'); if(o) o.textContent='выключен'; });
    }
    else if (id === 'nb-p-nref') loadNodes();
    else if (id === 'nb-p-ngo') {
      var nid = $('nb-p-node').value;
      if (!nid || (state.node && nid === state.node.id)) { toast('Этот сервер уже используется'); return; }
      ask('Переключить сервер?', 'Текущая сессия будет завершена, её данные уничтожены. Новая откроется на выбранном узле.', 'Переключить', function(){ switchNode(nid); });
    }
  }
  panel.addEventListener('input', onInput);
  panel.addEventListener('change', onChange);
  panel.addEventListener('click', onClick);
  quick.addEventListener('input', onInput);
  quick.addEventListener('change', onChange);
  quick.addEventListener('click', onClick);

  function panelToggle(force){
    var on = force !== undefined ? force : !panel.classList.contains('on');
    panel.classList.toggle('on', on);
    $('nb-gear').classList.toggle('on', on);
    prefs.panel = on; save();
    setTimeout(fit, 320);
  }
  $('nb-gear').addEventListener('click', function(){ panelToggle(); });

  /* ---------- статус / таймер ---------- */
  function refreshStatus(){
    if (dead || switching) return;
    api('', 'GET', undefined, 12000).then(function (d) {
      var rebuild = false;
      if (d.perks && JSON.stringify(d.perks) !== JSON.stringify(state.perks)) { state.perks = d.perks; rebuild = true; }
      if (d.plan && d.plan !== state.plan) { state.plan = d.plan; rebuild = true; }
      state.settings = d.settings || state.settings;
      state.resolutions = d.resolutions || state.resolutions;
      state.node = d.node || state.node;
      state.startUrl = d.startUrl || state.startUrl;
      state.idleTimeoutSec = d.idleTimeoutSec || 0;
      if (d.version) state.version = d.version;
      if (d.hover === false) hoverOK = false;
      if (d.fps) {
        var mn = d.fps.min || 10, mx = d.fps.max || 25;
        if (mn !== state.fpsMin || mx !== state.fpsMax) { state.fpsMin = mn; state.fpsMax = mx; rebuild = true; }
      }
      state.total = (d.expiresInSec || 0) + 1;
      endsAt = Date.now() + (d.expiresInSec || 0)*1000;
      if (d.createdAt) startedAt = d.createdAt;
      if (d.url) updateUrl(d.url);
      $('nb-c-node').textContent = state.node ? state.node.label : 'узел';
      $('nb-c-plan').textContent = state.plan;
      $('nb-c-res').textContent = (state.settings.width||1280) + '×' + (state.settings.height||800);
      if (state.version) $('nb-c-eng').textContent = 'Chromium ' + String(state.version).split('.')[0];
      var on = $('nb-o-node'); if (on) on.textContent = state.node ? state.node.label : '—';
      var op = $('nb-o-px'); if (op) op.textContent = state.settings.proxy ? 'включён' : 'выключен';
      var c = cl(prefs.fps, state.fpsMin, state.fpsMax);
      if (c !== prefs.fps) { prefs.fps = c; save(); rebuild = true; }
      if (rebuild) { buildPanel(); buildQuick(); } else syncOut();
      tick();
    }).catch(function (e) {
      if (e.message !== 'ended' && !firstFrame) overlay('Сервер недоступен', e.message || 'Повторяю подключение…', false, true);
    });
  }
  function tick(){
    if (dead) return;
    var left = Math.max(0, Math.round((endsAt - Date.now())/1000));
    $('nb-clock').textContent = fmt(left);
    var ol = $('nb-o-left'); if (ol) ol.textContent = fmt(left);
    var orr = $('nb-o-run'); if (orr) orr.textContent = fmt((Date.now() - startedAt)/1000);
    var frac = state.total > 0 ? left/state.total : 0;
    var ring = document.querySelector('#nb-ring .fgc');
    if (ring) ring.setAttribute('stroke-dashoffset', String((62.83*(1-frac)).toFixed(2)));
    var box = $('nb-timer');
    box.classList.toggle('warn', left <= 300 && left > 60);
    box.classList.toggle('crit', left <= 60 && left > 0);
    if (left <= 0 && endsAt > 0) { api('', 'DELETE', undefined, 8000).catch(function(){}); kill('Время сессии истекло.'); }
  }
  function loadNodes(){
    fetch('/api/nodes', { credentials:'same-origin', cache:'no-store' })
      .then(function(r){ return r.json(); })
      .then(function(d){ state.nodes = d.nodes || []; buildPanel(); })
      .catch(function(){});
  }

  /* ---------- уход со страницы ---------- */
  function bye(){
    if (!sid || dead) return;
    try { navigator.sendBeacon('/api/session/' + sid + '/bye', new Blob(['{}'], { type:'application/json' })); } catch(e){}
    try {
      var h = { 'content-type':'application/json', 'x-nexus-origin':location.origin };
      if (token) h['x-nexus-session-token'] = token;
      fetch('/api/session/' + sid + '/bye', { method:'POST', headers:h, credentials:'same-origin', keepalive:true, body:'{}' });
    } catch(e){}
  }
  window.addEventListener('pagehide', bye);
  window.addEventListener('beforeunload', function(){ stopLoops(); bye(); });
  document.addEventListener('visibilitychange', function(){
    if (document.hidden) bye();
    else if (!dead && !switching) { clearTimeout(pumpT); refreshStatus(); netPing(); pump(); }
  });

  /* ---------- старт ---------- */
  if (!/^[a-f0-9]{12}$/.test(sid)) {
    buildPanel(); buildQuick(); fit();
    overlay('Ссылка на сессию недействительна', 'Идентификатор сессии отсутствует или повреждён. Создайте новую сессию.', true, false);
    return;
  }
  buildPanel(); buildQuick();
  panelToggle(window.innerWidth >= 1100 ? prefs.panel !== false : false);
  fit();
  refreshStatus(); loadNodes(); netPing();
  setLoading(true);
  pump();
  statT = setInterval(refreshStatus, 15000);
  clockT = setInterval(tick, 1000);
  netT = setInterval(netPing, 5000);
})();
