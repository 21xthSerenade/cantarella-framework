export const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cantarella Framework</title>
<style>
  :root { color-scheme: dark; --bg:#0b0f14; --panel:#121a22; --line:#22303d; --text:#e6edf3; --muted:#93a4b3; --accent:#39c5bb; --warn:#f0b429; --bad:#f26d6d; }
  * { box-sizing: border-box; }
  body { margin:0; font-family: ui-sans-serif, system-ui, sans-serif; background:var(--bg); color:var(--text); }
  header { padding:20px 24px 8px; }
  h1 { margin:0; font-size:24px; letter-spacing:.02em; }
  .sub { color:var(--muted); margin-top:4px; }
  .banner { margin:14px 24px 0; padding:10px 14px; border:1px solid var(--line); border-radius:10px; background:var(--panel); color:var(--muted); }
  main { display:grid; grid-template-columns: 300px 1fr; gap:16px; padding:16px 24px 24px; }
  @media (max-width: 820px) { main { grid-template-columns: 1fr; } }
  section { background:var(--panel); border:1px solid var(--line); border-radius:14px; padding:16px; }
  h2 { margin:0 0 12px; font-size:15px; text-transform:uppercase; letter-spacing:.08em; color:var(--muted); }
  .cat { display:flex; justify-content:space-between; gap:8px; width:100%; text-align:left; background:none; border:0; color:var(--text); padding:7px 8px; border-radius:8px; cursor:pointer; font:inherit; }
  .cat:hover, .cat.active { background:#1a2632; }
  .badge { font-size:11px; padding:2px 7px; border-radius:999px; border:1px solid var(--line); color:var(--muted); white-space:nowrap; }
  .badge.high, .badge.critical { color:var(--bad); border-color:var(--bad); }
  .badge.medium { color:var(--warn); border-color:var(--warn); }
  .module { border:1px solid var(--line); border-radius:12px; padding:14px; margin-bottom:12px; }
  .module h3 { margin:0 0 4px; font-size:16px; }
  .module p { margin:0 0 10px; color:var(--muted); }
  label { display:block; font-size:12px; color:var(--muted); margin:8px 0 4px; }
  input { width:100%; padding:9px 10px; border-radius:8px; border:1px solid var(--line); background:#0d141b; color:var(--text); font:inherit; }
  button.run { margin-top:12px; padding:9px 16px; border:0; border-radius:9px; background:var(--accent); color:#04211e; font-weight:700; cursor:pointer; }
  pre { white-space:pre-wrap; word-break:break-word; background:#0d141b; border:1px solid var(--line); border-radius:10px; padding:12px; min-height:90px; }
  .row { display:flex; justify-content:space-between; gap:10px; padding:7px 0; border-bottom:1px solid var(--line); color:var(--muted); }
  .row b { color:var(--text); font-weight:600; }
  a { color:var(--accent); }
</style>
</head>
<body>
<header>
  <h1>Cantarella Framework</h1>
  <div class="sub">Local GUI · same engine as the CLI</div>
</header>
<div class="banner" id="updateBanner">[i] Checking internal tools…</div>
<main>
  <section>
    <h2>Categories</h2>
    <div id="categories"></div>
    <h2 style="margin-top:20px">External tools</h2>
    <div id="tools"></div>
  </section>
  <div>
    <section>
      <h2>Modules</h2>
      <div id="modules"></div>
    </section>
    <section style="margin-top:16px">
      <h2>Run output</h2>
      <pre id="output">Choose a module and run it.</pre>
    </section>
    <section style="margin-top:16px">
      <h2>History</h2>
      <div id="history"></div>
    </section>
  </div>
</main>
<script>
let state = null;
let activeCategory = "all";
const $ = (id) => document.getElementById(id);
async function load() {
  state = await (await fetch("/api/status")).json();
  $("updateBanner").textContent = "[i] " + state.update_message;
  renderCategories(); renderModules(); renderTools(); renderHistory();
}
function renderCategories() {
  const all = [{id:"all",name:"All modules"}, ...state.categories];
  $("categories").innerHTML = all.map(c =>
    '<button class="cat' + (c.id===activeCategory?" active":"") + '" data-cat="' + c.id + '"><span>' + c.name + '</span>' +
    (c.risk ? '<span class="badge high">high risk</span>' : '') + '</button>').join("");
  document.querySelectorAll("[data-cat]").forEach(btn => btn.onclick = () => { activeCategory = btn.dataset.cat; renderCategories(); renderModules(); });
}
function renderModules() {
  const modules = state.modules.filter(m => activeCategory === "all" || m.category === activeCategory);
  $("modules").innerHTML = modules.length ? modules.map(m =>
    '<article class="module"><h3>' + m.name + ' <span class="badge ' + m.risk + '">' + m.risk + '</span> <span class="badge">' + m.kind + '</span></h3>' +
    '<p>' + m.description + '</p><code>' + m.id + '</code>' +
    '<label>Target</label><input id="target-' + cssId(m.id) + '" placeholder="example.com">' +
    (m.options||[]).map(o => '<label>' + o.name + ' — ' + o.description + '</label><input id="opt-' + cssId(m.id) + '-' + o.name + '" value="' + (o.default ?? "") + '">').join("") +
    '<button class="run" data-run="' + m.id + '">Run</button></article>').join("")
    : '<p style="color:var(--muted)">No modules in this category yet.</p>';
  document.querySelectorAll("[data-run]").forEach(btn => btn.onclick = () => runModule(btn.dataset.run));
}
function cssId(id) { return id.replace(/[^a-z0-9]/gi, "-"); }
function renderTools() {
  $("tools").innerHTML = state.external_tools.length ? state.external_tools.map(t =>
    '<div class="row"><span><b>' + t.name + '</b> (' + t.command + ')</span><span>' + (t.ready ? "ready" : "not found") + '</span></div>').join("")
    : '<div class="row"><span>No external tools required.</span></div>';
}
function renderHistory() {
  $("history").innerHTML = state.history.length ? state.history.map(r =>
    '<div class="row"><span><b>' + r.module_id + '</b> · ' + (r.target || "-") + ' · ' + r.status + '</span>' +
    '<span><a href="/api/report?format=markdown&run=' + encodeURIComponent(r.run_id) + '">Markdown</a> · ' +
    '<a href="/api/report?format=html&run=' + encodeURIComponent(r.run_id) + '">HTML</a></span></div>').join("")
    : '<div class="row"><span>No runs yet.</span></div>';
}
async function runModule(id) {
  const module = state.modules.find(m => m.id === id);
  const options = {};
  for (const o of module.options || []) {
    const value = $("opt-" + cssId(id) + "-" + o.name).value;
    options[o.name] = o.type === "number" ? Number(value) : value;
  }
  $("output").textContent = "Running " + id + "…";
  const job = await (await fetch("/api/run", {method:"POST", headers:{"content-type":"application/json"},
    body: JSON.stringify({module_id:id, target:$("target-" + cssId(id)).value, options})})).json();
  const timer = setInterval(async () => {
    const status = await (await fetch("/api/jobs/" + job.job_id)).json();
    $("output").textContent = status.events.map(e => "[" + e.type + "] " + (e.message || e.summary || e.title || "")).join("\\n") +
      (status.summary ? "\\n\\n" + status.summary : "");
    if (status.status !== "running") { clearInterval(timer); load(); }
  }, 500);
}
load();
</script>
</body>
</html>
`;
