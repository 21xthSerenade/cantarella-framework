export const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0b0f14">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon.svg">
<title>Cantarella Framework</title>
<style>
  :root { color-scheme: dark; --bg:#0b0f14; --panel:#121a22; --panel2:#0d141b; --line:#22303d; --text:#e6edf3; --muted:#93a4b3; --accent:#39c5bb; --warn:#f0b429; --bad:#f26d6d; --orange:#f08c29; --green:#4cc38a; --blue:#8aa8d8; }
  * { box-sizing: border-box; }
  html, body { overflow-x: hidden; }
  body { margin:0; font-family: ui-sans-serif, system-ui, sans-serif; background:var(--bg); color:var(--text); }
  a { color:var(--accent); }
  .app { display:flex; min-height:100vh; min-height:100dvh; }
  .sidebar { width:200px; flex:0 0 200px; background:var(--panel2); border-right:1px solid var(--line); display:flex; flex-direction:column; position:sticky; top:0; height:100vh; height:100dvh; z-index:40; }
  .sidebar.collapsed { width:60px; flex-basis:60px; }
  .sidebar.collapsed .brand-name, .sidebar.collapsed .nav-label, .sidebar.collapsed .collapse-label { display:none; }
  .brand { display:flex; align-items:center; gap:10px; padding:16px 14px; border-bottom:1px solid var(--line); min-height:60px; }
  .brand .logo { color:var(--accent); font-size:22px; line-height:1; }
  .brand-name { font-weight:800; font-size:17px; white-space:nowrap; }
  .brand-name small { display:block; font-size:11px; color:var(--muted); font-weight:400; }
  .nav { flex:1; padding:10px 8px; display:flex; flex-direction:column; gap:2px; overflow-y:auto; }
  .nav button { display:flex; align-items:center; gap:10px; width:100%; padding:10px 12px; min-height:44px; background:none; border:0; color:var(--text); border-radius:8px; cursor:pointer; font:inherit; text-align:left; }
  .nav button:hover { background:#1a2632; }
  .nav button.active { background:#1a2632; color:var(--accent); font-weight:700; }
  .nav .icon { font-size:18px; width:24px; text-align:center; flex:0 0 24px; }
  .nav-label { white-space:nowrap; }
  .side-foot { padding:10px 8px; border-top:1px solid var(--line); display:flex; flex-direction:column; gap:2px; }
  .side-foot button { display:flex; align-items:center; gap:10px; width:100%; padding:10px 12px; min-height:44px; background:none; border:0; color:var(--text); border-radius:8px; cursor:pointer; font:inherit; text-align:left; }
  .side-foot button:hover { background:#1a2632; }
  .side-foot button.danger { color:var(--bad); }
  .main { flex:1; min-width:0; display:flex; flex-direction:column; }
  .topbar { display:flex; align-items:center; gap:12px; padding:12px 20px; border-bottom:1px solid var(--line); position:sticky; top:0; background:var(--bg); z-index:20; flex-wrap:wrap; }
  .hamburger { display:none; padding:8px 12px; min-height:42px; background:none; border:1px solid var(--line); border-radius:8px; color:var(--text); cursor:pointer; font-size:18px; }
  .search-box { flex:1; min-width:180px; display:flex; align-items:center; gap:8px; background:var(--panel2); border:1px solid var(--line); border-radius:9px; padding:10px 12px; color:var(--muted); cursor:pointer; }
  .search-box .kbd { margin-left:auto; font-size:11px; border:1px solid var(--line); border-radius:5px; padding:2px 6px; white-space:nowrap; }
  .pill { font-size:12px; padding:5px 10px; border-radius:999px; border:1px solid var(--line); color:var(--muted); white-space:nowrap; }
  .pill.ok { color:var(--green); border-color:#2c5a3d; }
  .clock { text-align:right; line-height:1.25; min-width:120px; }
  .clock .time { font-size:16px; font-weight:700; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .clock .date { font-size:12px; color:var(--muted); white-space:nowrap; }
  .content { padding:20px; width:100%; max-width:1200px; margin:0 auto; }
  .view.hidden { display:none; }
  .cards { display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:14px; }
  .card { background:var(--panel); border:1px solid var(--line); border-radius:12px; padding:14px; min-width:0; }
  .stat-num { font-size:22px; font-weight:700; color:var(--accent); font-variant-numeric:tabular-nums; }
  .stat-label { color:var(--muted); font-size:13px; margin-top:2px; }
  .grid2 { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:14px; margin-top:14px; }
  .grid3 { display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:14px; }
  section.panel { background:var(--panel); border:1px solid var(--line); border-radius:12px; padding:16px; min-width:0; }
  h2 { margin:0 0 12px; font-size:14px; text-transform:uppercase; letter-spacing:.08em; color:var(--muted); }
  .badge { font-size:11px; padding:2px 7px; border-radius:999px; border:1px solid var(--line); color:var(--muted); white-space:nowrap; }
  .badge.low { color:var(--green); border-color:#2c5a3d; }
  .badge.medium { color:var(--warn); border-color:#6b5416; }
  .badge.high { color:var(--orange); border-color:#6b3a16; }
  .badge.critical { color:var(--bad); border-color:#6b2323; }
  .badge.info { color:var(--blue); border-color:#2c3d5a; }
  .badge.ok { color:var(--green); border-color:#2c5a3d; }
  .badge.fail { color:var(--bad); border-color:#6b2323; }
  .badge.run { color:var(--warn); border-color:#6b5416; }
  .sev { font-size:11px; padding:3px 9px; border-radius:999px; border:1px solid var(--line); white-space:nowrap; font-weight:700; }
  .sev-low { color:var(--green); border-color:#2c5a3d; background:#12281c; }
  .sev-medium { color:var(--warn); border-color:#6b5416; background:#2b230d; }
  .sev-high { color:var(--orange); border-color:#6b3a16; background:#2b1a0d; }
  .sev-critical { color:var(--bad); border-color:#6b2323; background:#2b1212; }
  .sev-info { color:var(--blue); border-color:#2c3d5a; background:#131c2b; }
  .row { display:flex; justify-content:space-between; gap:10px; padding:8px 0; border-bottom:1px solid var(--line); color:var(--muted); align-items:center; min-width:0; }
  .row:last-child { border-bottom:0; }
  .row b { color:var(--text); font-weight:600; }
  .row.clickable { cursor:pointer; border-radius:8px; padding:8px; margin:0 -8px; }
  .row.clickable:hover { background:#16202b; }
  .btn { padding:10px 16px; min-height:42px; border:0; border-radius:9px; background:var(--accent); color:#04211e; font-weight:700; cursor:pointer; font:inherit; }
  .btn.ghost { background:none; border:1px solid var(--line); color:var(--text); }
  .btn.small { padding:7px 12px; min-height:38px; }
  .btn:disabled { opacity:.5; cursor:default; }
  input, select { width:100%; padding:10px; border-radius:8px; border:1px solid var(--line); background:var(--panel2); color:var(--text); font:inherit; }
  input[type="checkbox"] { width:auto; }
  label { display:block; font-size:12px; color:var(--muted); margin:10px 0 4px; }
  pre.output { white-space:pre-wrap; word-break:break-word; background:var(--panel2); border:1px solid var(--line); border-radius:10px; padding:12px; min-height:120px; max-height:420px; overflow:auto; font-size:13px; margin:0; }
  .bars { display:flex; align-items:flex-end; gap:6px; height:90px; margin-top:8px; }
  .bar-col { flex:1; display:flex; flex-direction:column; align-items:center; gap:4px; min-width:0; justify-content:flex-end; height:100%; }
  .bar { width:100%; max-width:34px; background:var(--accent); border-radius:4px 4px 0 0; min-height:2px; }
  .bar-label { font-size:11px; color:var(--muted); white-space:nowrap; }
  .cat-btn { display:flex; justify-content:space-between; gap:8px; width:100%; text-align:left; background:none; border:0; color:var(--text); padding:9px 10px; border-radius:8px; cursor:pointer; font:inherit; min-height:42px; align-items:center; }
  .cat-btn:hover, .cat-btn.active { background:#1a2632; }
  .cat-btn.active { color:var(--accent); font-weight:700; }
  .cat-chevron { display:none; color:var(--muted); width:18px; flex:0 0 18px; text-align:center; }
  .cat-mods { padding:2px 0 6px 22px; }
  .pwa-hint { display:flex; gap:10px; align-items:center; justify-content:space-between; background:var(--panel); border:1px solid var(--line); border-left:3px solid var(--accent); border-radius:12px; padding:12px 14px; margin-bottom:14px; }
  .pwa-hint p { margin:0; }
  .mod-row { display:flex; justify-content:space-between; gap:8px; align-items:center; padding:9px 10px; border-radius:8px; cursor:pointer; min-height:42px; }
  .mod-row:hover, .mod-row.active { background:#1a2632; }
  .mod-row.active { color:var(--accent); font-weight:700; }
  .mod-row .badges { display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end; }
  .filter-row { display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px; align-items:center; }
  .chip { padding:8px 14px; min-height:38px; border-radius:999px; border:1px solid var(--line); background:none; color:var(--text); cursor:pointer; font:inherit; }
  .chip.active { background:var(--accent); color:#04211e; border-color:var(--accent); font-weight:700; }
  .log-row { display:grid; grid-template-columns:170px minmax(0,1fr) 150px 110px 80px 90px 90px; gap:10px; align-items:center; padding:10px 12px; border:1px solid var(--line); border-radius:10px; margin-bottom:8px; cursor:pointer; background:var(--panel); }
  .log-row:hover { background:#16202b; }
  .log-row.selected { border-color:var(--accent); }
  .log-name { overflow:hidden; white-space:nowrap; font-weight:700; min-width:0; }
  .marquee { display:inline-block; white-space:nowrap; animation:marquee 8s linear infinite; }
  @keyframes marquee { 0%, 15% { transform:translateX(0); } 85%, 100% { transform:translateX(-50%); } }
  .log-cell { color:var(--muted); font-size:13px; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .palette { position:fixed; inset:0; background:rgba(0,0,0,.65); display:flex; justify-content:center; padding:12vh 12px 12px; z-index:50; }
  .palette.hidden { display:none; }
  .palette-box { width:min(560px, 94vw); background:var(--panel); border:1px solid var(--line); border-radius:14px; padding:14px; height:fit-content; max-height:72vh; overflow:auto; }
  .palette-item { padding:10px; border-radius:8px; cursor:pointer; display:flex; justify-content:space-between; gap:8px; align-items:center; }
  .palette-item.sel { background:#1a2632; }
  .palette-item .kind { color:var(--muted); font-size:12px; white-space:nowrap; }
  .palette-group { font-size:11px; text-transform:uppercase; letter-spacing:.08em; color:var(--muted); margin:12px 4px 4px; }
  .detail-head { position:relative; }
  .detail-name { font-size:28px; font-weight:800; word-break:break-all; margin:0; line-height:1.2; }
  .detail-meta { color:var(--muted); margin-top:8px; display:flex; gap:16px; flex-wrap:wrap; font-size:13px; }
  .detail-labels { display:flex; gap:8px; flex-wrap:wrap; justify-content:flex-end; margin-top:14px; }
  .timeline { background:var(--panel2); border:1px solid var(--line); border-radius:10px; padding:12px; max-height:480px; overflow:auto; font-family:ui-monospace, SFMono-Regular, Menlo, monospace; font-size:13px; white-space:pre-wrap; word-break:break-word; }
  .tl-finding-low { color:var(--green); }
  .tl-finding-medium { color:var(--warn); }
  .tl-finding-high { color:var(--orange); }
  .tl-finding-critical { color:var(--bad); }
  .tl-finding-info { color:var(--blue); }
  .tl-error { color:var(--bad); }
  .muted { color:var(--muted); }
  .run-bar { display:flex; gap:12px; align-items:flex-end; flex-wrap:wrap; margin-top:14px; padding-top:14px; border-top:1px solid var(--line); }
  .run-bar .field { flex:1; min-width:160px; }
  .run-bar label { margin-top:0; }
  @media (max-width: 860px) {
    .sidebar { position:fixed; left:0; top:0; bottom:0; transform:translateX(-105%); transition:transform .2s ease; }
    .sidebar.open { transform:none; }
    .sidebar.collapsed { width:200px; flex-basis:200px; }
    .sidebar.collapsed .brand-name, .sidebar.collapsed .nav-label, .sidebar.collapsed .collapse-label { display:inline; }
    .hamburger { display:inline-flex; }
    .cards { grid-template-columns:repeat(2, minmax(0,1fr)); }
    .grid2, .grid3 { grid-template-columns:minmax(0,1fr); }
    .content { padding:14px; }
    .clock .date { display:none; }
    .log-row { grid-template-columns:120px minmax(0,1fr) 90px; }
    .hide-mobile { display:none; }
    .detail-name { font-size:22px; }
    .cat-chevron { display:inline; }
  }
</style>
</head>
<body>
<div class="app">
  <aside class="sidebar" id="sidebar">
    <div class="brand"><span class="logo">&#9960;&#65038;</span><span class="brand-name">Cantarella<small>Security Framework</small></span></div>
    <nav class="nav" id="nav">
      <button data-view="dashboard"><span class="icon">&#9638;</span><span class="nav-label">Dashboard</span></button>
      <button data-view="categories"><span class="icon">&#9644;</span><span class="nav-label">Categories</span></button>
      <button data-view="modules"><span class="icon">&#9647;</span><span class="nav-label">All Modules</span></button>
      <button data-view="log"><span class="icon">&#8803;</span><span class="nav-label">Log</span></button>
      <button data-view="help"><span class="icon">?</span><span class="nav-label">Help</span></button>
      <button data-view="settings"><span class="icon">&#9881;&#65038;</span><span class="nav-label">Settings</span></button>
    </nav>
    <div class="side-foot">
      <button id="collapseBtn"><span class="icon" id="collapseIcon">&laquo;</span><span class="collapse-label">Collapse</span></button>
      <button class="danger" id="stopBtn"><span class="icon">&#9167;&#65038;</span><span class="nav-label">Stop GUI</span></button>
    </div>
  </aside>
  <div class="main">
    <header class="topbar">
      <button class="hamburger" id="hamburger" aria-label="Menu">&#9776;</button>
      <div class="search-box" id="searchBox"><span>Search modules, categories, commands</span><span class="kbd">Ctrl K</span></div>
      <span class="pill" id="versionPill">-</span>
      <span class="pill" id="updatePill">Checking updates</span>
      <div class="clock"><div class="time" id="clockTime">--:--:--</div><div class="date" id="clockDate">-</div></div>
    </header>
    <main class="content">
      <section class="view" id="view-dashboard"></section>
      <section class="view hidden" id="view-categories"></section>
      <section class="view hidden" id="view-modules"></section>
      <section class="view hidden" id="view-log"></section>
      <section class="view hidden" id="view-log-detail"></section>
      <section class="view hidden" id="view-help"></section>
      <section class="view hidden" id="view-settings"></section>
    </main>
  </div>
</div>
<div class="palette hidden" id="palette">
  <div class="palette-box">
    <input id="paletteInput" placeholder="Type to search modules, categories, commands" autocomplete="off">
    <div id="paletteResults"></div>
  </div>
</div>
<script>
let state = null;
let runsCache = null;
let runsCacheAt = 0;
let view = 'dashboard';
let activeCategory = null;
let selectedModuleId = null;
let mobileExpandedCategory = null;
let pwaHintDismissed = false;
try { pwaHintDismissed = localStorage.getItem('canta.pwaHint') === 'dismissed'; } catch (e) {}
let logFilter = 'all';
let logDate = '';
let logSearch = '';
let logRows = [];
let logSelected = 0;
let logDetailId = null;
let paletteEntries = [];
let paletteSelected = 0;
let outputText = 'Choose a module and run it.';
let outputJobId = null;
let outputTimer = null;
let logScrollToSelected = false;
let sidebarCollapsed = false;
try { sidebarCollapsed = localStorage.getItem('canta.sidebar') === 'collapsed'; } catch (e) {}
let updateChecksOn = true;
try { updateChecksOn = localStorage.getItem('canta.update') !== 'off'; } catch (e) {}

function $(id) { return document.getElementById(id); }
function esc(value) {
  return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function pad(n) { return String(n).padStart(2, '0'); }
function fmtClock(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
function fmtClockMs(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + '.' + String(d.getMilliseconds()).padStart(3, '0');
}
function fmtTime(iso) { if (!iso) return '-'; const d = new Date(iso); if (Number.isNaN(d.getTime())) return '-'; return fmtClock(d); }
function fmtDate(iso) { if (!iso) return '-'; const d = new Date(iso); if (Number.isNaN(d.getTime())) return '-'; return d.getDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()] + ' ' + d.getFullYear(); }
function fmtDuration(ms) {
  if (ms == null || !Number.isFinite(ms)) return '-';
  if (ms < 1000) return Math.round(ms) + 'ms';
  return (ms / 1000).toFixed(2) + 's';
}
function severityOf(event) { return event.severity || 'info'; }
function eventText(event) {
  if (event.type === 'progress') return '[progress] ' + (event.message || '');
  if (event.type === 'result') return '[result] ' + (event.summary || '');
  if (event.type === 'finding') return '[finding] [' + String(severityOf(event)).toUpperCase() + '] ' + (event.title || '') + (event.description ? ' - ' + event.description : '');
  if (event.type === 'done') return '[done] ' + (event.summary || '');
  if (event.type === 'error') return '[error] ' + (event.message || '');
  return '[' + event.type + ']';
}
function eventClass(event) {
  if (event.type === 'finding') return 'tl-finding-' + severityOf(event);
  if (event.type === 'error') return 'tl-error';
  return '';
}
function riskBadge(risk) { return '<span class="badge ' + esc(risk || 'info') + '">' + esc(risk || 'info') + '</span>'; }
function statusBadge(status) {
  if (status === 'completed') return '<span class="badge ok">completed</span>';
  if (status === 'failed') return '<span class="badge fail">failed</span>';
  return '<span class="badge run">running</span>';
}
function severityChips(counts) {
  const order = ['low', 'medium', 'high', 'critical', 'info'];
  return order.map(function (sev) {
    return '<span class="sev sev-' + sev + '">' + String(counts[sev] || 0) + ' ' + sev + '</span>';
  }).join('');
}
function countSeverity(events) {
  const counts = { info: 0, low: 0, medium: 0, high: 0, critical: 0 };
  events.forEach(function (e) { if (e.type === 'finding') counts[severityOf(e)] = (counts[severityOf(e)] || 0) + 1; });
  return counts;
}
function isNarrow() { return window.innerWidth <= 860; }
function isStandalone() {
  if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
  return window.navigator.standalone === true;
}
function dismissPwaHint() {
  pwaHintDismissed = true;
  try { localStorage.setItem('canta.pwaHint', 'dismissed'); } catch (e) {}
  renderDashboard();
}
function pwaHintHtml() {
  if (isStandalone() || pwaHintDismissed) return '';
  return '<div class="pwa-hint"><p>Tip: add Cantarella to your home screen to open it like an app, without the browser bars.</p><button class="btn ghost small" id="pwaHintDismiss">Dismiss</button></div>';
}
function tickClock() {
  const now = new Date();
  $('clockTime').textContent = fmtClock(now);
  $('clockDate').textContent = now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}
function applySidebar() {
  $('sidebar').classList.toggle('collapsed', sidebarCollapsed);
  $('collapseIcon').textContent = sidebarCollapsed ? '»' : '«';
  try { localStorage.setItem('canta.sidebar', sidebarCollapsed ? 'collapsed' : 'open'); } catch (e) {}
}
function toggleSidebar() {
  if (window.innerWidth <= 860) { $('sidebar').classList.toggle('open'); return; }
  sidebarCollapsed = !sidebarCollapsed;
  applySidebar();
}
function showView(next) {
  view = next;
  document.querySelectorAll('.view').forEach(function (el) { el.classList.add('hidden'); });
  const target = $('view-' + next);
  if (target) target.classList.remove('hidden');
  document.querySelectorAll('#nav button').forEach(function (btn) { btn.classList.toggle('active', btn.getAttribute('data-view') === next || (next === 'log-detail' && btn.getAttribute('data-view') === 'log')); });
  $('sidebar').classList.remove('open');
  if (!state) return;
  if (next === 'dashboard') renderDashboard();
  if (next === 'categories') renderCategories();
  if (next === 'modules') renderModules();
  if (next === 'log') renderLog();
  if (next === 'log-detail') renderLogDetail();
  if (next === 'help') renderHelp();
  if (next === 'settings') renderSettings();
}
function buildPaletteEntries() {
  const entries = [];
  if (!state) return entries;
  state.modules.forEach(function (m) { entries.push({ label: m.name + '  ' + m.id, sub: m.category + ' · ' + m.risk + ' · ' + m.kind, action: function () { openModule(m.id); } }); });
  state.categories.forEach(function (c) { entries.push({ label: c.name, sub: 'category', action: function () { activeCategory = c.id; showView('categories'); } }); });
  [['Dashboard', 'dashboard'], ['Categories', 'categories'], ['All Modules', 'modules'], ['Log', 'log'], ['Help', 'help'], ['Settings', 'settings']].forEach(function (pair) { entries.push({ label: 'Go to ' + pair[0], sub: 'page', action: function () { showView(pair[1]); } }); });
  entries.push({ label: 'Stop GUI', sub: 'command', action: function () { stopGui(); } });
  return entries;
}
function openPalette() {
  paletteEntries = buildPaletteEntries();
  $('palette').classList.remove('hidden');
  $('paletteInput').value = '';
  renderPalette('');
  setTimeout(function () { $('paletteInput').focus(); }, 0);
}
function closePalette() { $('palette').classList.add('hidden'); }
function renderPalette(query) {
  const q = query.trim().toLowerCase();
  const filtered = paletteEntries.filter(function (e) { return !q || e.label.toLowerCase().indexOf(q) !== -1 || e.sub.toLowerCase().indexOf(q) !== -1; }).slice(0, 30);
  paletteSelected = 0;
  window.__paletteFiltered = filtered;
  if (!filtered.length) { $('paletteResults').innerHTML = '<p class="muted">No matches.</p>'; return; }
  $('paletteResults').innerHTML = filtered.map(function (e, i) {
    return '<div class="palette-item' + (i === paletteSelected ? ' sel' : '') + '" data-idx="' + i + '"><span>' + esc(e.label) + '</span><span class="kind">' + esc(e.sub) + '</span></div>';
  }).join('');
  $('paletteResults').querySelectorAll('.palette-item').forEach(function (el) {
    el.onclick = function () { const e = filtered[Number(el.getAttribute('data-idx'))]; closePalette(); e.action(); };
  });
}
function paletteMove(delta) {
  const filtered = window.__paletteFiltered || [];
  if (!filtered.length) return;
  paletteSelected = (paletteSelected + delta + filtered.length) % filtered.length;
  $('paletteResults').querySelectorAll('.palette-item').forEach(function (el, i) { el.classList.toggle('sel', i === paletteSelected); });
}
function paletteChoose() {
  const filtered = window.__paletteFiltered || [];
  const entry = filtered[paletteSelected];
  if (!entry) return;
  closePalette();
  entry.action();
}
function openModule(moduleId) {
  const m = state.modules.find(function (x) { return x.id === moduleId; });
  if (!m) return;
  activeCategory = m.category;
  selectedModuleId = moduleId;
  showView('categories');
}
function renderOutput() {
  const el = $('dashboardOutput');
  if (el) el.textContent = outputText;
}
function startRun(moduleId, target, options) {
  const m = state.modules.find(function (x) { return x.id === moduleId; });
  if (!m) { outputText = 'Module not found: ' + moduleId; renderOutput(); return; }
  if (outputTimer) { clearInterval(outputTimer); outputTimer = null; }
  showView('dashboard');
  outputText = 'Running ' + m.id + ' against ' + (target || '-') + '...';
  renderOutput();
  fetch('/api/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ module_id: moduleId, target: target, options: options || {} }) })
    .then(function (r) { return r.json(); })
    .then(function (job) {
      if (job.error) { outputText = 'Error: ' + job.error; renderOutput(); return; }
      outputJobId = job.job_id;
      outputTimer = setInterval(function () { pollOutput(job.job_id); }, 500);
      pollOutput(job.job_id);
    })
    .catch(function (err) { outputText = 'Error starting run: ' + err.message; renderOutput(); });
}
function pollOutput(jobId) {
  fetch('/api/jobs/' + jobId).then(function (r) { return r.json(); }).then(function (job) {
    const lines = job.events.map(function (e) { return (e.at ? '[' + fmtClockMs(e.at) + '] ' : '') + eventText(e); });
    outputText = lines.join('\\n') + (job.summary ? '\\n\\n' + job.summary : '');
    renderOutput();
    if (job.status !== 'running') {
      clearInterval(outputTimer); outputTimer = null;
      runsCache = null; runsCacheAt = 0;
      load(true);
    }
  }).catch(function () {});
}
function stopGui() {
  if (!window.confirm('Stop the Cantarella GUI server? The page will stop responding.')) return;
  fetch('/api/stop', { method: 'POST' }).catch(function () {});
  document.body.innerHTML = '<div style="padding:40px;font-family:ui-sans-serif,system-ui,sans-serif;background:#0b0f14;color:#e6edf3;min-height:100vh"><h1>Cantarella GUI stopped.</h1><p>You can close this tab. Run <code>canta gui</code> again to start it.</p></div>';
}
function load(keep) {
  const url = '/api/status' + (updateChecksOn ? '' : '?update=0');
  return fetch(url).then(function (r) { return r.json(); }).then(function (data) {
    state = data;
    runsCache = null; runsCacheAt = 0;
    $('versionPill').textContent = 'v' + state.version;
    if (!updateChecksOn || !state.update_message) {
      $('updatePill').textContent = updateChecksOn ? 'Up to date' : 'Update checks off';
      $('updatePill').classList.remove('ok');
    } else {
      $('updatePill').textContent = state.update_message;
      $('updatePill').classList.add('ok');
    }
    showView(view);
  }).catch(function () {
    $('updatePill').textContent = 'Could not load status';
  });
}
function moduleCounts() {
  const wrappers = state.modules.filter(function (m) { return m.kind === 'wrapper'; }).length;
  const native = state.modules.filter(function (m) { return m.kind === 'native'; }).length;
  const ready = state.external_tools.filter(function (t) { return t.ready; }).length;
  return { total: state.modules.length, wrappers: wrappers, native: native, ready: ready, tools: state.external_tools.length };
}
function fetchRuns(limit) {
  const now = Date.now();
  if (runsCache && now - runsCacheAt < 5000) return Promise.resolve(runsCache);
  return fetch('/api/runs?limit=' + (limit || 100)).then(function (r) { return r.json(); }).then(function (data) {
    runsCache = data.runs || [];
    runsCacheAt = now;
    return runsCache;
  }).catch(function () { return []; });
}
function renderDashboard() {
  const c = moduleCounts();
  const el = $('view-dashboard');
  el.innerHTML =
    pwaHintHtml() +
    '<div class="cards">' +
    '<div class="card"><div class="stat-num">' + c.total + '</div><div class="stat-label">Modules</div></div>' +
    '<div class="card"><div class="stat-num">' + c.wrappers + '</div><div class="stat-label">Wrappers</div></div>' +
    '<div class="card"><div class="stat-num">' + c.native + '</div><div class="stat-label">Native</div></div>' +
    '<div class="card"><div class="stat-num">' + c.ready + ' of ' + c.tools + '</div><div class="stat-label">External tools ready</div></div>' +
    '</div>' +
    '<div class="grid2">' +
    '<div><section class="panel"><h2>Usage</h2><div id="usageChart"><p class="muted">Loading usage</p></div><h2 style="margin-top:16px">Most used modules</h2><div id="mostUsed"></div></section>' +
    '<section class="panel" style="margin-top:14px"><h2>Quick Run</h2><label>Module</label><input id="quickModule" list="moduleList" placeholder="e.g. nuclei"><datalist id="moduleList">' + state.modules.map(function (m) { return '<option value="' + esc(m.id) + '">'; }).join('') + '</datalist><label>Target</label><input id="quickTarget" placeholder="example.com"><button class="btn" id="quickRunBtn" style="margin-top:12px;width:100%">Run</button></section></div>' +
    '<div><section class="panel"><h2>Run output</h2><pre class="output" id="dashboardOutput">' + esc(outputText) + '</pre></section>' +
    '<section class="panel" style="margin-top:14px"><h2>History</h2><div id="historyList"></div></section></div>' +
    '</div>';
  $('quickRunBtn').onclick = function () {
    const id = $('quickModule').value.trim();
    const target = $('quickTarget').value.trim();
    if (!id) return;
    startRun(id, target, {});
  };
  const dismissBtn = $('pwaHintDismiss');
  if (dismissBtn) dismissBtn.onclick = dismissPwaHint;
  renderUsage();
  renderHistoryList();
}
function renderUsage() {
  fetchRuns(100).then(function (runs) {
    const days = [];
    const now = new Date();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      days.push({ key: d.toDateString(), label: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()], count: 0 });
    }
    const byModule = {};
    runs.forEach(function (r) {
      if (!r.finished_at) return;
      const key = new Date(r.finished_at).toDateString();
      const day = days.find(function (x) { return x.key === key; });
      if (day) day.count += 1;
      byModule[r.module_id] = (byModule[r.module_id] || 0) + 1;
    });
    const max = Math.max.apply(null, days.map(function (d) { return d.count; }).concat([1]));
    const chart = $('usageChart');
    if (chart) {
      chart.innerHTML = '<p class="muted">Runs per day, last 7 days</p><div class="bars">' + days.map(function (d) {
        return '<div class="bar-col"><div class="bar" style="height:' + Math.max(2, Math.round((d.count / max) * 80)) + 'px" title="' + d.count + ' runs"></div><span class="bar-label">' + d.label + '</span></div>';
      }).join('') + '</div>';
    }
    const top = Object.keys(byModule).map(function (id) { return { id: id, n: byModule[id] }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 5);
    const mu = $('mostUsed');
    if (mu) {
      mu.innerHTML = top.length ? top.map(function (t) { return '<div class="row"><span><b>' + esc(t.id) + '</b></span><span>' + t.n + ' runs</span></div>'; }).join('') : '<p class="muted">No runs yet.</p>';
    }
  });
}
function renderHistoryList() {
  const list = $('historyList');
  if (!list || !state) return;
  if (!state.history.length) { list.innerHTML = '<p class="muted">No runs yet.</p>'; return; }
  list.innerHTML = state.history.map(function (r) {
    return '<div class="row clickable" data-run="' + esc(r.run_id) + '"><span>' + statusBadge(r.status) + ' <b>' + esc(r.module_id) + '</b> &middot; ' + esc(r.target || '-') + '</span><span>' + esc(fmtDate(r.finished_at)) + ' ' + esc(fmtTime(r.finished_at)) + '</span></div>';
  }).join('');
  list.querySelectorAll('[data-run]').forEach(function (el) { el.onclick = function () { openLogDetail(el.getAttribute('data-run')); }; });
}
function renderCategories() {
  const el = $('view-categories');
  if (!activeCategory) activeCategory = state.categories[0] ? state.categories[0].id : 'all';
  if (isNarrow() && mobileExpandedCategory === null) mobileExpandedCategory = activeCategory;
  const cat = state.categories.find(function (c) { return c.id === activeCategory; });
  const mods = state.modules.filter(function (m) { return m.category === activeCategory; });
  const toolsFor = new Map();
  mods.forEach(function (m) { (m.external_tools || []).forEach(function (t) { toolsFor.set(t.command, t.name); }); });
  const toolRows = [];
  toolsFor.forEach(function (name, command) {
    const found = state.external_tools.find(function (t) { return t.command === command; });
    toolRows.push({ name: name, command: command, ready: found ? found.ready : false });
  });
  if (!selectedModuleId || !mods.some(function (m) { return m.id === selectedModuleId; })) selectedModuleId = mods.length ? mods[0].id : null;
  const selected = state.modules.find(function (m) { return m.id === selectedModuleId; });
  el.innerHTML =
    '<div class="grid3">' +
    '<section class="panel"><h2>Categories</h2>' + state.categories.map(function (c) {
      const count = state.modules.filter(function (m) { return m.category === c.id; }).length;
      const expanded = isNarrow() && mobileExpandedCategory === c.id;
      const inline = expanded ? '<div class="cat-mods">' + state.modules.filter(function (m) { return m.category === c.id; }).map(function (m) {
        return '<div class="mod-row' + (m.id === selectedModuleId && c.id === activeCategory ? ' active' : '') + '" data-mod="' + esc(m.id) + '"><span>' + esc(m.name) + '</span><span class="badges">' + riskBadge(m.risk) + '<span class="badge">' + esc(m.kind) + '</span></span></div>';
      }).join('') + '</div>' : '';
      return '<button class="cat-btn' + (c.id === activeCategory ? ' active' : '') + '" data-cat="' + esc(c.id) + '"><span class="cat-chevron">' + (expanded ? '&#9660;' : '&#9656;') + '</span><span>' + esc(c.name) + '</span><span class="badge">' + count + '</span></button>' + inline;
    }).join('') + '</section>' +
    '<section class="panel"><h2>' + esc(cat ? cat.name : 'Modules') + ' Modules</h2>' + (mods.length ? mods.map(function (m) {
      return '<div class="mod-row' + (m.id === selectedModuleId ? ' active' : '') + '" data-mod="' + esc(m.id) + '"><span>' + esc(m.name) + '</span><span class="badges">' + riskBadge(m.risk) + '<span class="badge">' + esc(m.kind) + '</span></span></div>';
    }).join('') : '<p class="muted">No modules in this category yet.</p>') + '</section>' +
    '<section class="panel"><h2>External Tools</h2>' + (toolRows.length ? toolRows.map(function (t) {
      return '<div class="row"><span><b>' + esc(t.name) + '</b> <span class="muted">(' + esc(t.command) + ')</span></span><span>' + (t.ready ? '<span class="badge ok">ready</span>' : '<span class="badge fail">not found</span>') + '</span></div>';
    }).join('') : '<p class="muted">No external tools for these modules.</p>') + '</section>' +
    '</div>' +
    (selected ? '<div class="run-bar"><div class="field"><label>Selected Module</label><div><b>' + esc(selected.name) + '</b> ' + riskBadge(selected.risk) + ' <span class="badge">' + esc(selected.kind) + '</span></div><p class="muted">' + esc(selected.description || '') + '</p></div><div class="field"><label>Target</label><input id="catTarget" placeholder="example.com"></div><button class="btn" id="catRunBtn">Run</button></div>' : '');
  el.querySelectorAll('[data-cat]').forEach(function (btn) { btn.onclick = function () {
    const id = btn.getAttribute('data-cat');
    if (isNarrow()) {
      mobileExpandedCategory = mobileExpandedCategory === id ? null : id;
    }
    activeCategory = id;
    selectedModuleId = null;
    renderCategories();
  }; });
  el.querySelectorAll('[data-mod]').forEach(function (row) { row.onclick = function () { selectedModuleId = row.getAttribute('data-mod'); renderCategories(); }; });
  const runBtn = $('catRunBtn');
  if (runBtn) runBtn.onclick = function () { startRun(selectedModuleId, $('catTarget').value.trim(), {}); };
}
let modSearch = '';
let modRisk = 'all';
let modKind = 'all';
let modCategory = 'all';
function renderModules() {
  const el = $('view-modules');
  const risks = ['all', 'info', 'low', 'medium', 'high', 'critical'];
  const kinds = ['all', 'wrapper', 'native'];
  const filtered = state.modules.filter(function (m) {
    if (modRisk !== 'all' && m.risk !== modRisk) return false;
    if (modKind !== 'all' && m.kind !== modKind) return false;
    if (modCategory !== 'all' && m.category !== modCategory) return false;
    if (modSearch) {
      const q = modSearch.toLowerCase();
      if ((m.name + ' ' + m.id + ' ' + (m.description || '')).toLowerCase().indexOf(q) === -1) return false;
    }
    return true;
  });
  el.innerHTML =
    '<section class="panel"><h2>All Modules (' + filtered.length + ' of ' + state.modules.length + ')</h2>' +
    '<div class="filter-row"><input id="modSearch" placeholder="Search modules" value="' + esc(modSearch) + '" style="flex:2;min-width:160px">' +
    '<select id="modRisk" style="flex:1;min-width:110px">' + risks.map(function (r) { return '<option value="' + r + '"' + (modRisk === r ? ' selected' : '') + '>' + (r === 'all' ? 'Any risk' : r) + '</option>'; }).join('') + '</select>' +
    '<select id="modKind" style="flex:1;min-width:110px">' + kinds.map(function (k) { return '<option value="' + k + '"' + (modKind === k ? ' selected' : '') + '>' + (k === 'all' ? 'Any kind' : k) + '</option>'; }).join('') + '</select>' +
    '<select id="modCategory" style="flex:1;min-width:140px"><option value="all">Any category</option>' + state.categories.map(function (c) { return '<option value="' + esc(c.id) + '"' + (modCategory === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></div>' +
    (filtered.length ? filtered.map(function (m) {
      const cssId = m.id.replace(/[^a-z0-9]/gi, '-');
      return '<div class="row" style="flex-wrap:wrap"><span style="min-width:0"><b>' + esc(m.name) + '</b> <span class="muted">' + esc(m.id) + '</span><br><span class="muted">' + esc(m.description || '') + '</span></span><span style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">' + riskBadge(m.risk) + '<span class="badge">' + esc(m.kind) + '</span><input id="target-' + esc(cssId) + '" placeholder="target" style="width:150px"><button class="btn small" data-run="' + esc(m.id) + '">Run</button></span></div>';
    }).join('') : '<p class="muted">No modules match the filters.</p>') + '</section>';
  $('modSearch').oninput = function (e) { modSearch = e.target.value; const pos = e.target.selectionStart; renderModules(); const input = $('modSearch'); input.focus(); input.setSelectionRange(pos, pos); };
  $('modRisk').onchange = function (e) { modRisk = e.target.value; renderModules(); };
  $('modKind').onchange = function (e) { modKind = e.target.value; renderModules(); };
  $('modCategory').onchange = function (e) { modCategory = e.target.value; renderModules(); };
  el.querySelectorAll('[data-run]').forEach(function (btn) { btn.onclick = function () {
    const id = btn.getAttribute('data-run');
    const input = $('target-' + id.replace(/[^a-z0-9]/gi, '-'));
    startRun(id, input ? input.value.trim() : '', {});
  }; });
}
function renderLog() {
  const el = $('view-log');
  el.innerHTML =
    '<section class="panel"><h2>Log</h2>' +
    '<div class="filter-row">' +
    ['all', 'completed', 'failed', 'running'].map(function (f) { return '<button class="chip' + (logFilter === f ? ' active' : '') + '" data-filter="' + f + '">' + f.charAt(0).toUpperCase() + f.slice(1) + '</button>'; }).join('') +
    '<input id="logDate" type="date" value="' + esc(logDate) + '" style="width:170px">' +
    '<input id="logSearch" placeholder="Search tool or target" value="' + esc(logSearch) + '" style="flex:1;min-width:160px">' +
    '</div><div id="logRows"><p class="muted">Loading logs</p></div>' +
    '<p class="muted">Tip: use the up and down arrow keys to move between rows, Enter to open the detail.</p></section>';
  el.querySelectorAll('[data-filter]').forEach(function (btn) { btn.onclick = function () { logFilter = btn.getAttribute('data-filter'); renderLog(); }; });
  $('logDate').onchange = function (e) { logDate = e.target.value; renderLog(); };
  $('logSearch').oninput = function (e) { logSearch = e.target.value; renderLogRows(); };
  renderLogRows();
}
function filteredRuns(runs) {
  return runs.filter(function (r) {
    if (logFilter !== 'all' && r.status !== logFilter) return false;
    if (logDate) {
      const d = r.finished_at || r.started_at;
      if (!d || d.slice(0, 10) !== logDate) return false;
    }
    if (logSearch) {
      const q = logSearch.toLowerCase();
      if (((r.module_name || '') + ' ' + (r.module_id || '') + ' ' + (r.target || '')).toLowerCase().indexOf(q) === -1) return false;
    }
    return true;
  });
}
function renderLogRows() {
  fetchRuns(100).then(function (runs) {
    logRows = filteredRuns(runs);
    if (logSelected >= logRows.length) logSelected = Math.max(0, logRows.length - 1);
    const box = $('logRows');
    if (!box) return;
    if (!logRows.length) { box.innerHTML = '<p class="muted">No logs match the filters.</p>'; return; }
    box.innerHTML = logRows.map(function (r, i) {
      return '<div class="log-row' + (i === logSelected ? ' selected' : '') + '" data-run="' + esc(r.run_id) + '" data-idx="' + i + '">' +
        '<div class="log-name"><span class="log-name-text">' + esc(r.module_name || r.module_id) + '</span></div>' +
        '<div class="log-cell">' + esc(r.target || '-') + '<br><span class="muted">' + esc(fmtTime(r.finished_at || r.started_at)) + ' &middot; ' + esc(fmtDate(r.finished_at || r.started_at)) + '</span></div>' +
        '<div class="hide-mobile">' + statusBadge(r.status) + '</div>' +
        '<div class="log-cell hide-mobile">' + esc(fmtDuration(r.duration_ms)) + '</div>' +
        '<div class="log-cell hide-mobile">' + String(r.findings == null ? '-' : r.findings) + ' findings</div>' +
        '<div><button class="btn small" data-detail="' + esc(r.run_id) + '">Detail</button></div>' +
        '</div>';
    }).join('');
    applyMarquee();
    box.querySelectorAll('.log-row').forEach(function (row) {
      row.onclick = function () { openLogDetail(row.getAttribute('data-run')); };
    });
    box.querySelectorAll('[data-detail]').forEach(function (btn) {
      btn.onclick = function (e) { e.stopPropagation(); openLogDetail(btn.getAttribute('data-detail')); };
    });
    if (logScrollToSelected) {
      logScrollToSelected = false;
      const sel = box.querySelector('.log-row.selected');
      if (sel) sel.scrollIntoView({ block: 'nearest' });
    }
  });
}
function applyMarquee() {
  document.querySelectorAll('.log-name').forEach(function (cell) {
    const text = cell.querySelector('.log-name-text');
    if (!text) return;
    if (cell.scrollWidth > cell.clientWidth + 2) {
      const name = text.textContent;
      text.classList.add('marquee');
      text.textContent = name + '   •   ' + name + '   •   ';
    }
  });
}
function openLogDetail(runId) { logDetailId = runId; showView('log-detail'); }
function renderLogDetail() {
  const el = $('view-log-detail');
  el.innerHTML = '<section class="panel"><p class="muted">Loading log</p></section>';
  fetch('/api/runs/' + encodeURIComponent(logDetailId)).then(function (r) { return r.json(); }).then(function (data) {
    if (data.error) { el.innerHTML = '<section class="panel"><p>Log not found.</p></section>'; return; }
    const record = data.record;
    const results = data.results || {};
    const events = results.events || [];
    const counts = countSeverity(events);
    const duration = results.started_at && results.finished_at ? (new Date(results.finished_at).getTime() - new Date(results.started_at).getTime()) : null;
    const timeline = events.map(function (e) { return '<div class="' + eventClass(e) + '">' + esc((e.at ? '[' + fmtClockMs(e.at) + '] ' : '') + eventText(e)) + '</div>'; }).join('');
    el.innerHTML =
      '<button class="btn ghost" id="backLogs" style="margin-bottom:14px">&larr; Back to Logs</button>' +
      '<section class="panel"><div class="detail-head">' +
      '<h1 class="detail-name">' + esc(record.module_name || record.module_id) + '</h1>' +
      '<div class="detail-meta"><span>target: ' + esc(record.target || '-') + '</span><span>' + esc(fmtTime(record.finished_at || results.started_at)) + ' &middot; ' + esc(fmtDate(record.finished_at || results.started_at)) + '</span><span>duration: ' + esc(fmtDuration(duration)) + '</span></div>' +
      '<div class="detail-labels">' + statusBadge(record.status) + severityChips(counts) + '</div>' +
      '</div></section>' +
      '<div class="filter-row" style="margin-top:14px">' +
      '<a class="btn ghost" style="text-decoration:none;display:inline-flex;align-items:center" href="/api/report?format=markdown&run=' + encodeURIComponent(record.run_id) + '">Download Markdown</a>' +
      '<a class="btn ghost" style="text-decoration:none;display:inline-flex;align-items:center" href="/api/report?format=html&run=' + encodeURIComponent(record.run_id) + '">Download HTML</a>' +
      '<button class="btn" id="rerunBtn">Re-run</button>' +
      '<button class="btn ghost" id="copyBtn">Copy log</button>' +
      '</div>' +
      '<section class="panel"><h2>Event timeline (' + events.length + ' events)</h2><div class="timeline" id="timelineBox">' + (timeline || '<span class="muted">No events recorded for this run.</span>') + '</div></section>';
    $('backLogs').onclick = function () { showView('log'); };
    $('rerunBtn').onclick = function () { startRun(record.module_id, record.target || '', {}); };
    $('copyBtn').onclick = function () {
      const text = events.map(function (e) { return (e.at ? '[' + fmtClockMs(e.at) + '] ' : '') + eventText(e); }).join('\\n');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { $('copyBtn').textContent = 'Copied'; setTimeout(function () { $('copyBtn').textContent = 'Copy log'; }, 1500); });
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
    };
  }).catch(function () { el.innerHTML = '<section class="panel"><p>Could not load this log.</p></section>'; });
}
function renderHelp() {
  $('view-help').innerHTML =
    '<section class="panel"><h2>Help</h2>' +
    '<p>Cantarella Framework is a modular security framework. This local GUI shares the same engine as the <code>canta</code> command line. It only listens on 127.0.0.1, so only this machine can open it.</p>' +
    '<h2>Running a module</h2><p>Pick a module from Categories or All Modules, enter a target, and press Run. The run output stays on the Dashboard until you start another run. Every finished run is stored in the Log with its complete event timeline.</p>' +
    '<h2>Shortcuts</h2><p>Ctrl K opens the search palette. In the Log, use the up and down arrow keys to move between rows and Enter to open the detail. Esc closes the palette.</p>' +
    '<h2>Where the data comes from</h2><p>Module counts, external tool status, history and logs all come from the local engine and the workspace. Nothing is sent anywhere else.</p>' +
    '<h2>Stopping the GUI</h2><p>Use Stop GUI in the sidebar. The server stops and the terminal is free again. Start it again with <code>canta gui</code>.</p></section>';
}
function renderSettings() {
  const el = $('view-settings');
  el.innerHTML =
    '<section class="panel"><h2>Settings</h2>' +
    '<p><b>Version</b><br><span class="muted">' + esc(state.version || '-') + '</span></p>' +
    '<p><b>Workspace</b><br><span class="muted">' + esc(state.workspace || '-') + '</span></p>' +
    '<label><input type="checkbox" id="updateToggle"' + (updateChecksOn ? ' checked' : '') + '> Check for updates on load</label>' +
    '<p class="muted">When off, the update banner is hidden and no update check runs.</p>' +
    '<div class="filter-row"><button class="btn" id="doctorBtn">Re-run doctor</button></div>' +
    '<p class="muted" id="doctorMsg"></p>' +
    '<label><input type="checkbox" id="sidebarToggle"' + (sidebarCollapsed ? ' checked' : '') + '> Start with the sidebar collapsed</label>' +
    '</section>';
  $('updateToggle').onchange = function (e) {
    updateChecksOn = e.target.checked;
    try { localStorage.setItem('canta.update', updateChecksOn ? 'on' : 'off'); } catch (err) {}
    load(true);
  };
  $('sidebarToggle').onchange = function (e) { sidebarCollapsed = e.target.checked; applySidebar(); };
  $('doctorBtn').onclick = function () {
    $('doctorMsg').textContent = 'Checking external tools...';
    load(true).then(function () { const c = moduleCounts(); $('doctorMsg').textContent = 'Doctor finished: ' + c.ready + ' of ' + c.tools + ' external tools ready.'; });
  };
}
$('searchBox').onclick = openPalette;
$('paletteInput').addEventListener('input', function (e) { renderPalette(e.target.value); });
$('palette').addEventListener('click', function (e) { if (e.target === $('palette')) closePalette(); });
$('collapseBtn').onclick = toggleSidebar;
$('hamburger').onclick = function () { $('sidebar').classList.toggle('open'); };
$('stopBtn').onclick = stopGui;
document.querySelectorAll('#nav button').forEach(function (btn) { btn.onclick = function () { showView(btn.getAttribute('data-view')); }; });
document.addEventListener('keydown', function (e) {
  const typing = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
  if (!$('palette').classList.contains('hidden')) {
    if (e.key === 'Escape') { closePalette(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); paletteMove(1); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); paletteMove(-1); return; }
    if (e.key === 'Enter') { e.preventDefault(); paletteChoose(); return; }
    return;
  }
  if (e.key === 'Escape') { $('sidebar').classList.remove('open'); return; }
  if (typing) return;
  if (view === 'log') {
    if (e.key === 'ArrowDown') { e.preventDefault(); logSelected = Math.min(logRows.length - 1, logSelected + 1); logScrollToSelected = true; renderLogRows(); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); logSelected = Math.max(0, logSelected - 1); logScrollToSelected = true; renderLogRows(); return; }
    if (e.key === 'Enter' && logRows[logSelected]) { e.preventDefault(); openLogDetail(logRows[logSelected].run_id); return; }
  }
});
applySidebar();
tickClock();
setInterval(tickClock, 1000);
load(false);
</script>
`;
