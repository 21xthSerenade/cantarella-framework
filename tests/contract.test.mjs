import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { CATEGORIES, discoverModules, findModule, runModule } from "../packages/core/dist/index.js";
import { validateManifest, validateToolInstall } from "../packages/module-sdk/dist/index.js";
import {
  BANNER,
  COMPACT_BANNER,
  GOODBYE_BANNER,
  GOODBYE_COMPACT_BANNER,
  PLAIN_BANNER,
  centerLines,
  selectBanner,
  selectGoodbyeBanner,
} from "../packages/cli/dist/banner.js";
import {
  CLEAR_SCREEN_FULL,
  buildMainMenuItems,
  buildSubmenuItems,
  goodbyeScreen,
  helpScreen,
  renderMainHeader,
  wrapText,
} from "../packages/cli/dist/ui.js";
import { appOpener, browserOpener, parseGuiArgs } from "../packages/cli/dist/open.js";
import {
  PALETTE_COMMANDS,
  buildPaletteEntries,
  computeMenuLayout,
  computeMenuWindow,
  debounce,
  filterPaletteEntries,
  gridMove,
  isKnownPromptCommand,
  menuColumnWidth,
  paletteBoxLines,
  paletteRows,
  parsePromptCommand,
} from "../packages/cli/dist/menu.js";
import {
  DOCTOR_CHECK_INTERVAL_MS,
  cachePath,
  clearUiCache,
  doctorCheckDue,
  fingerprintModules,
  kickOffBackgroundUpdateCheck,
  readUiCache,
  refreshUiCache,
} from "../packages/cli/dist/uicache.js";
import { checkNodeVersion, ensureFirstRun } from "../packages/cli/dist/firstrun.js";
import { checkToolCommands, countExternalTools } from "../packages/cli/dist/doctor.js";
import {
  buildInstallCommands,
  buildUpdateCommands,
  collectInstallableTools,
  detectPlatform,
  installTools,
  resolveInstallStep,
  sourceLabel,
  stripGoModuleVersion,
  updateTools,
} from "../packages/cli/dist/install-tools.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("hello module is discovered with a valid manifest", async () => {
  const modules = await discoverModules(root);
  const hello = findModule(modules, "hello");
  assert.ok(hello);
  assert.equal(hello.manifest.category, "lab");
  assert.equal(hello.manifest.risk, "info");
});

test("manifest validation rejects missing fields", () => {
  assert.throws(() => validateManifest({ id: "broken" }), /missing required field/);
});

test("hello module runs and saves human-readable results", async () => {
  process.env.CANTA_HOME = await mkdtemp(path.join(os.tmpdir(), "cantarella-test-"));
  const modules = await discoverModules(root);
  const hello = findModule(modules, "hello");
  assert.ok(hello);
  const outcome = await runModule(root, hello, "example.com");
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  assert.equal(results.module.id, "hello");
  assert.equal(results.target, "example.com");
  assert.match(results.summary, /example\.com/);
});

test("phase 1 modules are discovered", async () => {
  const modules = await discoverModules(root);
  assert.ok(findModule(modules, "network/port-scanner"));
  assert.ok(findModule(modules, "recon/subdomain-finder"));
  const nmap = findModule(modules, "network/nmap");
  assert.ok(nmap);
  assert.equal(nmap.manifest.kind, "wrapper");
});

test("port scanner finds a local open port and history/report work", async () => {
  const net = await import("node:net");
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const modules = await discoverModules(root);
    const scanner = findModule(modules, "network/port-scanner");
    const outcome = await runModule(root, scanner, "127.0.0.1", { ports: String(port), timeout: 500 });
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /1 open/);
    const { listHistory, writeReport } = await import("../packages/core/dist/index.js");
    const history = await listHistory(root);
    assert.ok(history.some((record) => record.run_id === outcome.runId));
    const report = await writeReport(root, "markdown", outcome.runId);
    assert.match(await readFile(report, "utf8"), /Cantarella Report/);
  } finally {
    server.close();
  }
});

test("gui server serves status and runs hello", async () => {
  const { createGuiServer } = await import("../packages/gui/dist/index.js");
  const server = createGuiServer(root);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await (await fetch(`${base}/`)).text();
    assert.match(page, /Cantarella Framework/);
    const status = await (await fetch(`${base}/api/status`)).json();
    assert.ok(status.modules.some((module) => module.id === "hello"));
    assert.ok(status.categories.some((category) => category.id === "exploitation" && category.risk === "high"));
    const started = await (await fetch(`${base}/api/run`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ module_id: "hello", target: "example.com", options: {} }),
    })).json();
    let job;
    for (let i = 0; i < 40; i += 1) {
      job = await (await fetch(`${base}/api/jobs/${started.job_id}`)).json();
      if (job.status !== "running") break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(job.status, "completed");
    assert.match(job.summary, /example\.com/);

    const crossOrigin = await fetch(`${base}/api/run`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example" },
      body: JSON.stringify({ module_id: "hello", target: "example.com", options: {} }),
    });
    assert.equal(crossOrigin.status, 403);

    const simpleRequest = await fetch(`${base}/api/run`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ module_id: "hello", target: "example.com", options: {} }),
    });
    assert.equal(simpleRequest.status, 415);
  } finally {
    server.close();
  }
});

test("third-party module installs from a folder and verifies by checksum", async () => {
  const { installModuleFromFolder, verifyInstalled } = await import("../packages/core/dist/index.js");
  const source = await mkdtemp(path.join(os.tmpdir(), "cantarella-module-"));
  const { writeFile } = await import("node:fs/promises");
  await writeFile(path.join(source, "module.json"), JSON.stringify({
    schema_version: 1, id: "lab/third-party", name: "Third Party", version: "1.0.0",
    category: "lab", kind: "native", risk: "low", description: "Installed test module.",
    entry: "index.mjs", core_api: "^0.1.0", options: [],
  }));
  await writeFile(path.join(source, "index.mjs"),
    'process.stdin.resume(); process.stdin.on("end", () => { console.log(JSON.stringify({type:"done",summary:"ok"})); });');
  const record = await installModuleFromFolder(root, source);
  assert.equal(record.id, "lab/third-party");
  assert.match(record.checksum_sha256, /^[a-f0-9]{64}$/);
  const verified = await verifyInstalled(root, "lab/third-party");
  assert.equal(verified[0].ok, true);
  const modules = await discoverModules(root);
  assert.ok(findModule(modules, "lab/third-party"));
});

test("python template module runs through the core", async () => {
  const { createModuleTemplate } = await import("../packages/core/dist/index.js");
  const directory = await createModuleTemplate(root, "lab/python-template-test", "python");
  try {
    const modules = await discoverModules(root);
    const loaded = findModule(modules, "lab/python-template-test");
    assert.ok(loaded);
    const outcome = await runModule(root, loaded, "example.com");
    assert.equal(outcome.status, "completed");
  } finally {
    const { rm } = await import("node:fs/promises");
    await rm(directory, { recursive: true, force: true });
  }
});

test("correlation, diff, log analyzer, and report templates work", async () => {
  const { correlate, diffRuns, writeReport } = await import("../packages/core/dist/index.js");
  const { writeFile } = await import("node:fs/promises");
  const logPath = path.join(os.tmpdir(), `cantarella-auth-${Date.now()}.log`);
  await writeFile(logPath, Array.from({ length: 12 }, () =>
    "Failed password for root from 203.0.113.7 port 22 ssh2").join("\n"));
  const modules = await discoverModules(root);
  const analyzer = findModule(modules, "blue-team/log-analyzer");
  assert.ok(analyzer);
  const outcome = await runModule(root, analyzer, logPath);
  assert.equal(outcome.status, "completed");
  assert.match(outcome.summary, /12 failed logins/);
  const { correlation, mapPath } = await correlate(root);
  assert.ok(correlation.runs >= 1);
  assert.ok(correlation.findings.some((finding) => finding.title.includes("failed logins")));
  assert.match(await readFile(mapPath, "utf8"), /Target Map/);
  const report = await writeReport(root, "markdown", outcome.runId, "incident");
  assert.match(await readFile(report, "utf8"), /## Timeline/);
  await assert.rejects(() => diffRuns(root, "missing-run", outcome.runId));
});

test("update check reports a newer npm version", async () => {
  const http = await import("node:http");
  const server = http.createServer((request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ version: "9.9.9" }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.CANTA_REGISTRY_URL = `http://127.0.0.1:${server.address().port}/latest`;
  try {
    const { checkForUpdate } = await import("../packages/core/dist/index.js");
    const status = await checkForUpdate("0.7.0");
    assert.equal(status.update_available, true);
    assert.equal(status.latest, "9.9.9");
  } finally {
    delete process.env.CANTA_REGISTRY_URL;
    server.close();
  }
});

test("new native modules run", async () => {
  const modules = await discoverModules(root);
  for (const id of ["web/http-headers", "recon/dns-records", "password/hash-identifier", "osint/username-checker"]) {
    assert.ok(findModule(modules, id), id);
  }
  const hash = findModule(modules, "password/hash-identifier");
  const outcome = await runModule(root, hash, "5d41402abc4b2a76b9719d911017c592");
  assert.equal(outcome.status, "completed");
  const http = await import("node:http");
  const server = http.createServer((request, response) => {
    response.writeHead(200, { "x-content-type-options": "nosniff" });
    response.end("ok");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const headers = findModule(modules, "web/http-headers");
    const checked = await runModule(root, headers, `http://127.0.0.1:${server.address().port}/`);
    assert.equal(checked.status, "completed");
    assert.match(checked.summary, /Header check finished/);
  } finally {
    server.close();
  }
});

test("tls, secret, openapi, and file-hash modules are discovered and run locally", async () => {
  const modules = await discoverModules(root);
  for (const id of ["network/tls-checker", "code-audit/secret-scanner", "api/openapi-checker", "forensics/file-hash"]) {
    assert.ok(findModule(modules, id), id);
  }
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-scan-"));
  const secretFile = path.join(dir, "config.txt");
  await writeFile(secretFile, 'api_key = "1234567890abcdef"\n');
  const secretOutcome = await runModule(root, findModule(modules, "code-audit/secret-scanner"), dir);
  assert.equal(secretOutcome.status, "completed");
  assert.match(secretOutcome.summary, /Secret scan finished/);
  const hashOutcome = await runModule(root, findModule(modules, "forensics/file-hash"), secretFile);
  assert.equal(hashOutcome.status, "completed");
  const specFile = path.join(dir, "openapi.json");
  await writeFile(specFile, JSON.stringify({
    openapi: "3.0.0",
    info: { title: "Demo", version: "1" },
    paths: { "/users": { get: {}, post: { security: [{ bearer: [] }] } } },
    components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } } },
  }));
  const apiOutcome = await runModule(root, findModule(modules, "api/openapi-checker"), specFile);
  assert.equal(apiOutcome.status, "completed");
});

test("devsecops, scope, timeline, and cloud modules run locally", async () => {
  const modules = await discoverModules(root);
  for (const id of ["devsecops/package-audit", "bug-bounty/scope-checker", "incident-response/timeline-builder", "cloud/config-checker"]) {
    assert.ok(findModule(modules, id), id);
  }
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-batch-"));
  await writeFile(path.join(dir, "package.json"), JSON.stringify({ name: "demo", version: "1.0.0", dependencies: { leftpad: "1.0.0" }, scripts: { test: "node test.js" } }));
  await writeFile(path.join(dir, "package-lock.json"), "{}");
  assert.equal((await runModule(root, findModule(modules, "devsecops/package-audit"), dir)).status, "completed");
  const scopeFile = path.join(dir, "scope.txt");
  await writeFile(scopeFile, "*.example.com\n");
  assert.equal((await runModule(root, findModule(modules, "bug-bounty/scope-checker"), "app.example.com", { scope: scopeFile })).status, "completed");
  const logFile = path.join(dir, "events.log");
  await writeFile(logFile, "2026-12-02T10:00:00Z second\n2026-12-02T09:00:00Z first\n");
  assert.equal((await runModule(root, findModule(modules, "incident-response/timeline-builder"), logFile)).status, "completed");
  const cloudFile = path.join(dir, "config");
  await writeFile(cloudFile, "[default]\nregion = ap-southeast-3\noutput = json\n");
  assert.equal((await runModule(root, findModule(modules, "cloud/config-checker"), cloudFile)).status, "completed");
});

test("apk, wifi, banner, and cve modules are discovered; apk and banner run locally", async () => {
  const modules = await discoverModules(root);
  for (const id of ["mobile/apk-info", "wireless/wifi-scan", "internal/service-banner", "vuln-management/cve-lookup"]) {
    assert.ok(findModule(modules, id), id);
  }
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const { mkdir, writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-apk-"));
  await mkdir(path.join(dir, "lib", "arm64-v8a"), { recursive: true });
  await writeFile(path.join(dir, "AndroidManifest.xml"), "manifest");
  await writeFile(path.join(dir, "classes.dex"), "dex");
  await writeFile(path.join(dir, "lib", "arm64-v8a", "libdemo.so"), "so");
  const apk = path.join(dir, "demo.apk");
  await promisify(execFile)("zip", ["-qr", apk, "AndroidManifest.xml", "classes.dex", "lib"], { cwd: dir });
  assert.equal((await runModule(root, findModule(modules, "mobile/apk-info"), apk)).status, "completed");

  const net = await import("node:net");
  const server = net.createServer((socket) => socket.end("SSH-2.0-Demo\r\n"));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const outcome = await runModule(root, findModule(modules, "internal/service-banner"), `127.0.0.1:${server.address().port}`);
    assert.equal(outcome.status, "completed");
  } finally {
    server.close();
  }
});

test("evidence, workflow, exploit-reference, and cookie modules are discovered and run locally", async () => {
  const modules = await discoverModules(root);
  for (const id of ["reporting/evidence-indexer", "automation/workflow-plan", "exploitation/exploit-reference", "web/cookie-checker"]) {
    assert.ok(findModule(modules, id), id);
  }
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-evidence-"));
  await writeFile(path.join(dir, "note.txt"), "evidence");
  assert.equal((await runModule(root, findModule(modules, "reporting/evidence-indexer"), dir)).status, "completed");
  const planFile = path.join(dir, "plan.json");
  await writeFile(planFile, JSON.stringify({ name: "demo", steps: [{ module: "hello", target: "example.com" }] }));
  assert.equal((await runModule(root, findModule(modules, "automation/workflow-plan"), planFile)).status, "completed");
  const http = await import("node:http");
  const server = http.createServer((req, res) => {
    res.setHeader("set-cookie", "session=demo; Path=/");
    res.end("ok");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const outcome = await runModule(root, findModule(modules, "web/cookie-checker"), `http://127.0.0.1:${server.address().port}/`);
    assert.equal(outcome.status, "completed");
  } finally {
    server.close();
  }
});

test("cors, jwt, password-strength, and rdap modules are discovered and run locally", async () => {
  const modules = await discoverModules(root);
  for (const id of ["web/cors-checker", "api/jwt-inspector", "password/password-strength", "recon/rdap-lookup"]) {
    assert.ok(findModule(modules, id), id);
  }
  const jwt = `${Buffer.from(JSON.stringify({ alg: "HS256" })).toString("base64url")}.${Buffer.from(JSON.stringify({ sub: "demo", exp: 4102444800 })).toString("base64url")}.signature`;
  assert.equal((await runModule(root, findModule(modules, "api/jwt-inspector"), jwt)).status, "completed");
  assert.equal((await runModule(root, findModule(modules, "password/password-strength"), "Correct-Horse-42!")).status, "completed");
  const http = await import("node:http");
  const server = http.createServer((req, res) => {
    res.setHeader("access-control-allow-origin", "https://example.com");
    res.end("ok");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const outcome = await runModule(root, findModule(modules, "web/cors-checker"), `http://127.0.0.1:${server.address().port}/`);
    assert.equal(outcome.status, "completed");
  } finally {
    server.close();
  }
});

test("ffuf, nikto, whatweb, and sqlmap wrappers are discovered with external tools", async () => {
  const modules = await discoverModules(root);
  for (const id of ["web/ffuf", "web/nikto", "recon/whatweb", "web/sqlmap"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
    assert.ok(found.manifest.external_tools?.length, id);
  }
});

test("nuclei, sherlock, httpx wrappers and kev lookup are discovered", async () => {
  const modules = await discoverModules(root);
  for (const id of ["web/nuclei", "osint/sherlock", "recon/httpx"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
    assert.ok(found.manifest.external_tools?.length, id);
  }
  const kev = findModule(modules, "threat-intel/kev-lookup");
  assert.ok(kev);
  assert.equal(kev.manifest.kind, "native");
});

async function writeFakeBinary(dir, name, script) {
  const { writeFile, chmod } = await import("node:fs/promises");
  const file = path.join(dir, name);
  await writeFile(file, script, { mode: 0o755 });
  await chmod(file, 0o755);
}

test("nuclei wrapper parses JSONL findings from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "nuclei", `#!/bin/sh
echo '{"templateID":"http/missing-security-headers","info":{"name":"Missing Security Headers","severity":"info"},"host":"http://127.0.0.1:8080","matched-at":"2026-12-02T00:00:00Z"}'
echo '{"templateID":"ssl/expired-ssl","info":{"name":"Expired SSL","severity":"high"},"host":"http://127.0.0.1:8080","matched-at":"2026-12-02T00:00:01Z"}'
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "web/nuclei"), "http://127.0.0.1:8080");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 templates matched/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.findings[0].template_id, "http/missing-security-headers");
    assert.equal(result.data.findings[1].severity, "high");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("v1.10.0 modules are discovered", async () => {
  const modules = await discoverModules(root);
  for (const id of ["web/waf-detector", "recon/subfinder", "password/hashcat", "blue-team/clamscan", "devsecops/gitleaks", "mobile/apktool", "bug-bounty/waybackurls"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
    assert.ok(found.manifest.external_tools?.length, id);
  }
  for (const id of ["forensics/strings-extractor", "lab/base64-tool", "vuln-management/nessus-import"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "native");
  }
});

test("waf-detector wrapper parses the WAF name from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "wafw00f", `#!/bin/sh
echo "The site https://example.com is behind Cloudflare (Cloudflare Inc.) WAF."
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "web/waf-detector"), "https://example.com");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.detected, true);
    assert.match(result.data.waf, /Cloudflare/);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("subfinder wrapper parses subdomains from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "subfinder", `#!/bin/sh
echo "www.example.com"
echo "api.example.com"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "recon/subfinder"), "example.com");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 subdomains/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.deepEqual(result.data.subdomains, ["www.example.com", "api.example.com"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("hashcat wrapper parses recovered counts from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "hashcat", `#!/bin/sh
echo "Session.Name...: hashcat"
echo "Status.........: Cracked"
echo "Recovered......: 1/2 (50.00%) Digests"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "password/hashcat"), "hashes.txt");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.cracked, 1);
    assert.equal(result.data.total, 2);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("clamscan wrapper parses infected files from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "clamscan", `#!/bin/sh
echo "/tmp/eicar.txt: Eicar-Test-Signature FOUND"
echo "----------- SCAN SUMMARY -----------"
echo "Infected files: 1"
exit 1
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "blue-team/clamscan"), "/tmp");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /1 infected files/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.infected[0].file, "/tmp/eicar.txt");
    assert.equal(result.data.infected[0].signature, "Eicar-Test-Signature");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("strings extractor pulls printable strings from a fixture file", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "sample.bin");
  await writeFile(fixture, Buffer.from([0x68, 0x65, 0x6c, 0x6c, 0x6f, 0x00, 0x01, 0x77, 0x6f, 0x72, 0x6c, 0x64, 0x00, 0x74, 0x65, 0x73, 0x74, 0x31, 0x32, 0x33, 0x00, 0x61, 0x62, 0x00]));
  const modules = await discoverModules(root);
  const strings = findModule(modules, "forensics/strings-extractor");
  assert.ok(strings);
  const outcome = await runModule(root, strings, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.count, 3);
  assert.deepEqual(result.data.strings, ["hello", "world", "test123"]);
  const invalid = await runModule(root, strings, path.join(dir, "missing.bin"));
  assert.equal(invalid.status, "failed");
});

test("base64 tool encodes and decodes in base64, hex, and url formats", async () => {
  const modules = await discoverModules(root);
  const tool = findModule(modules, "lab/base64-tool");
  assert.ok(tool);
  const cases = [
    ["hello", {}, "aGVsbG8="],
    ["aGVsbG8=", { operation: "decode" }, "hello"],
    ["hello", { format: "hex" }, "68656c6c6f"],
    ["68656c6c6f", { operation: "decode", format: "hex" }, "hello"],
    ["a b", { format: "url" }, "a%20b"],
    ["a%20b", { operation: "decode", format: "url" }, "a b"],
  ];
  for (const [input, options, expected] of cases) {
    const outcome = await runModule(root, tool, input, options);
    assert.equal(outcome.status, "completed", `${input} ${JSON.stringify(options)}`);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.output, expected, `${input} ${JSON.stringify(options)}`);
  }
  const invalid = await runModule(root, tool, "hello", { operation: "scramble" });
  assert.equal(invalid.status, "failed");
});

test("gitleaks wrapper parses the JSON report from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "gitleaks", `#!/bin/sh
outpath=""
while [ $# -gt 0 ]; do
  case "$1" in
    --report-path) outpath="$2"; shift 2;;
    *) shift;;
  esac
done
mkdir -p "$(dirname "$outpath")"
echo '[{"RuleID":"aws-access-token","Description":"AWS Access Token","Secret":"AKIAIOSFODNN7EXAMPLE","File":"config.py","StartLine":4}]' > "$outpath"
exit 1
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "devsecops/gitleaks"), "repo");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /1 secrets/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.findings[0].rule, "aws-access-token");
    assert.equal(result.data.findings[0].file, "config.py");
    assert.equal(result.data.findings[0].line, 4);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("nessus import parses hosts and findings from a fixture file", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "scan.nessus");
  await writeFile(fixture, `<?xml version="1.0" ?>
<NessusClientData_v2>
<Report name="test">
<ReportHost name="192.168.1.10">
<ReportItem port="443" pluginID="12345" severity="4" pluginName="Critical Finding"><description>bad</description></ReportItem>
<ReportItem port="80" pluginID="12346" severity="2" pluginName="Medium Finding"><description>meh</description></ReportItem>
</ReportHost>
<ReportHost name="192.168.1.11">
<ReportItem port="22" pluginID="12347" severity="0" pluginName="Info Finding"><description>info</description></ReportItem>
</ReportHost>
</Report>
</NessusClientData_v2>
`);
  const modules = await discoverModules(root);
  const nessus = findModule(modules, "vuln-management/nessus-import");
  assert.ok(nessus);
  const outcome = await runModule(root, nessus, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.total, 3);
  assert.deepEqual(result.data.hosts, ["192.168.1.10", "192.168.1.11"]);
  assert.equal(result.data.by_severity.critical, 1);
  assert.equal(result.data.by_severity.medium, 1);
  assert.equal(result.data.by_severity.info, 1);
  assert.equal(result.data.findings[0].plugin_id, "12345");
  const invalid = await runModule(root, nessus, path.join(dir, "missing.nessus"));
  assert.equal(invalid.status, "failed");
});

test("apktool wrapper counts decoded files from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "apktool", `#!/bin/sh
outdir=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) outdir="$2"; shift 2;;
    *) shift;;
  esac
done
mkdir -p "$outdir/res"
printf '<manifest/>' > "$outdir/AndroidManifest.xml"
printf 'x' > "$outdir/res/values.xml"
printf 'x' > "$outdir/classes.dex"
echo "I: Using Apktool"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "mobile/apktool"), "app.apk");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /3 files/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.files, 3);
    assert.equal(result.data.manifest, true);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("waybackurls wrapper parses archived URLs from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "waybackurls", `#!/bin/sh
echo "https://example.com/"
echo "https://example.com/admin"
echo "https://example.com/login.php"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "bug-bounty/waybackurls"), "example.com");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /3 archived URLs/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.deepEqual(result.data.urls, ["https://example.com/", "https://example.com/admin", "https://example.com/login.php"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("sherlock wrapper parses found accounts from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "sherlock", `#!/bin/sh
echo "[*] Checking username demo"
echo "[+] GitHub: https://github.com/demo"
echo "[+] GitLab: https://gitlab.com/demo"
echo "Search complete"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "osint/sherlock"), "demo");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 accounts found/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.accounts[0].site, "GitHub");
    assert.equal(result.data.accounts[1].url, "https://gitlab.com/demo");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("httpx wrapper parses JSONL probes from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "httpx", `#!/bin/sh
echo '{"url":"http://127.0.0.1:8080","host":"127.0.0.1","scheme":"http","status_code":200,"title":"Demo","content_length":123,"technologies":["Nginx"]}'
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "recon/httpx"), "http://127.0.0.1:8080");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /1 results/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.probes[0].status_code, 200);
    assert.equal(result.data.probes[0].title, "Demo");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("kev lookup checks CISA KEV and EPSS through local stubs", async () => {
  const http = await import("node:http");
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    response.writeHead(200, { "content-type": "application/json" });
    if (url.pathname === "/kev.json") {
      response.end(JSON.stringify({
        catalogVersion: "2026.12.02",
        vulnerabilities: [{
          cveID: "CVE-2021-44228",
          vendorProject: "Apache",
          product: "Log4j",
          dateAdded: "2021-12-10",
          dueDate: "2021-12-24",
        }],
      }));
      return;
    }
    const cve = url.searchParams.get("cve");
    response.end(JSON.stringify({
      status: "OK",
      total: cve === "CVE-2021-44228" ? 1 : 0,
      data: cve === "CVE-2021-44228"
        ? [{ cve: "CVE-2021-44228", epss: "0.97454", percentile: "0.99998", date: "2026-12-02" }]
        : [],
    }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.CANTA_KEV_FEED_URL = `${base}/kev.json`;
  process.env.CANTA_EPSS_API_URL = `${base}/epss`;
  try {
    const modules = await discoverModules(root);
    const kev = findModule(modules, "threat-intel/kev-lookup");
    assert.ok(kev);
    const known = await runModule(root, kev, "CVE-2021-44228");
    assert.equal(known.status, "completed");
    assert.match(known.summary, /is in the CISA KEV catalog/);
    const knownResults = JSON.parse(await readFile(known.resultsPath, "utf8"));
    const knownData = knownResults.events.find((event) => event.type === "result").data;
    assert.equal(knownData.in_kev, true);
    assert.equal(knownData.vendor, "Apache");
    assert.equal(knownData.epss, 0.97454);
    const unknown = await runModule(root, kev, "CVE-2099-00001");
    assert.equal(unknown.status, "completed");
    assert.match(unknown.summary, /is not in the CISA KEV catalog/);
    const invalid = await runModule(root, kev, "not-a-cve");
    assert.equal(invalid.status, "failed");
  } finally {
    delete process.env.CANTA_KEV_FEED_URL;
    delete process.env.CANTA_EPSS_API_URL;
    server.close();
  }
});

test("lynis, semgrep, exiftool wrappers and cvss calculator are discovered", async () => {
  const modules = await discoverModules(root);
  for (const id of ["blue-team/lynis", "code-audit/semgrep", "forensics/exiftool"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
    assert.ok(found.manifest.external_tools?.length, id);
  }
  const cvss = findModule(modules, "bug-bounty/cvss-calculator");
  assert.ok(cvss);
  assert.equal(cvss.manifest.kind, "native");
});

test("lynis wrapper parses warnings and suggestions from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "lynis", `#!/bin/sh
echo "[ OK ] Test passed"
echo "[ WARNING ] Test warning one"
echo "[ SUGGESTION ] Test suggestion one"
echo "[ WARNING ] Test warning two"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "blue-team/lynis"), "localhost");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /3 findings/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.match(result.summary, /2 warnings and 1 suggestions/);
    assert.equal(result.data.warnings, 2);
    assert.equal(result.data.suggestions, 1);
    assert.equal(result.data.findings[0].level, "warning");
    assert.equal(result.data.findings[0].text, "Test warning one");
    assert.equal(result.data.findings[1].level, "suggestion");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("semgrep wrapper parses JSON findings from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "semgrep", `#!/bin/sh
echo '{"results":[{"check_id":"test.rule","path":"src/app.js","start":{"line":12},"extra":{"message":"Test finding","severity":"ERROR"}}],"errors":[]}'
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "code-audit/semgrep"), ".");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /1 findings/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.findings[0].check_id, "test.rule");
    assert.equal(result.data.findings[0].line, 12);
    assert.equal(result.data.findings[0].severity, "ERROR");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("exiftool wrapper parses JSON tags from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "exiftool", `#!/bin/sh
echo '[{"SourceFile":"photo.jpg","FileName":"photo.jpg","MIMEType":"image/jpeg","ImageWidth":800}]'
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "forensics/exiftool"), "photo.jpg");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /3 tags/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.source_file, "photo.jpg");
    assert.equal(result.data.tags.MIMEType, "image/jpeg");
    assert.equal(result.data.tags.ImageWidth, 800);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("cvss calculator scores known vectors", async () => {
  const modules = await discoverModules(root);
  const cvss = findModule(modules, "bug-bounty/cvss-calculator");
  assert.ok(cvss);
  const cases = [
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H", 9.8, "Critical"],
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H", 10.0, "Critical"],
    ["CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H", 8.8, "High"],
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N", 6.1, "Medium"],
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:N", 0.0, "None"],
  ];
  for (const [vector, score, severity] of cases) {
    const outcome = await runModule(root, cvss, vector);
    assert.equal(outcome.status, "completed", vector);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.base_score, score, vector);
    assert.equal(result.data.severity, severity, vector);
  }
  const invalid = await runModule(root, cvss, "not-a-vector");
  assert.equal(invalid.status, "failed");
});

test("aircrack-ng, netexec, prowler wrappers and subnet calculator are discovered", async () => {
  const modules = await discoverModules(root);
  for (const id of ["wireless/aircrack-ng", "internal/netexec", "cloud/prowler"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
    assert.ok(found.manifest.external_tools?.length, id);
  }
  const subnet = findModule(modules, "lab/subnet-calculator");
  assert.ok(subnet);
  assert.equal(subnet.manifest.kind, "native");
});

test("aircrack-ng wrapper parses a found key from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "aircrack-ng", `#!/bin/sh
echo "Reading packets, please wait..."
echo "KEY FOUND! [ hunter2 ]"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "wireless/aircrack-ng"), "capture.cap");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /key found/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.key_found, true);
    assert.equal(result.data.key, "hunter2");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("netexec wrapper parses hosts from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "nxc", `#!/bin/sh
echo "SMB 192.168.1.10 445 DC01 [*] Windows 10 Build 19045"
echo "SMB 192.168.1.11 445 WEB01 [*] Windows Server 2022 Build 20348"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "internal/netexec"), "192.168.1.0/24");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 hosts/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.hosts[0].host, "192.168.1.10");
    assert.equal(result.data.hosts[0].name, "DC01");
    assert.equal(result.data.hosts[1].port, 445);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("prowler wrapper parses check results from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "prowler", `#!/bin/sh
echo "PASS cloudtrail_enabled: CloudTrail is enabled"
echo "FAIL s3_public_access: S3 bucket allows public access"
echo "PASS iam_mfa_enabled: MFA is enabled"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "cloud/prowler"), "aws");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /1 failing, 2 passing/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.match(result.summary, /1 failing and 2 passing/);
    assert.equal(result.data.failed, 1);
    assert.equal(result.data.passed, 2);
    assert.equal(result.data.findings[1].status, "FAIL");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("subnet calculator computes network details for known CIDRs", async () => {
  const modules = await discoverModules(root);
  const subnet = findModule(modules, "lab/subnet-calculator");
  assert.ok(subnet);
  const cases = [
    ["192.168.1.0/24", "192.168.1.0", "192.168.1.255", "192.168.1.1", "192.168.1.254", 256, 254],
    ["10.0.0.0/8", "10.0.0.0", "10.255.255.255", "10.0.0.1", "10.255.255.254", 16777216, 16777214],
    ["192.168.1.5/24", "192.168.1.0", "192.168.1.255", "192.168.1.1", "192.168.1.254", 256, 254],
    ["192.168.1.1/32", "192.168.1.1", "192.168.1.1", "192.168.1.1", "192.168.1.1", 1, 1],
    ["192.168.1.0/31", "192.168.1.0", "192.168.1.1", "192.168.1.0", "192.168.1.1", 2, 2],
  ];
  for (const [input, network, broadcast, first, last, total, usable] of cases) {
    const outcome = await runModule(root, subnet, input);
    assert.equal(outcome.status, "completed", input);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.network, network, input);
    assert.equal(result.data.broadcast, broadcast, input);
    assert.equal(result.data.first_host, first, input);
    assert.equal(result.data.last_host, last, input);
    assert.equal(result.data.total_hosts, total, input);
    assert.equal(result.data.usable_hosts, usable, input);
  }
  const invalid = await runModule(root, subnet, "999.1.1.0/24");
  assert.equal(invalid.status, "failed");
});

test("jadx, metasploit, volatility wrappers and wordlist generator are discovered", async () => {
  const modules = await discoverModules(root);
  for (const id of ["mobile/jadx", "exploitation/metasploit", "incident-response/volatility"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
    assert.ok(found.manifest.external_tools?.length, id);
  }
  const wordlist = findModule(modules, "lab/wordlist-generator");
  assert.ok(wordlist);
  assert.equal(wordlist.manifest.kind, "native");
});

test("jadx wrapper counts decompiled sources from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "jadx", `#!/bin/sh
outdir=""
while [ $# -gt 0 ]; do
  case "$1" in
    -d) outdir="$2"; shift 2;;
    *) shift;;
  esac
done
mkdir -p "$outdir/com/example"
printf 'public class Main {}\\n' > "$outdir/com/example/Main.java"
printf 'public class Helper {}\\n' > "$outdir/com/example/Helper.java"
echo "INFO: decompiled 2 classes"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "mobile/jadx"), "app.apk");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 Java sources/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.java_files, 2);
    assert.ok(result.data.samples.some((sample) => sample.endsWith("Main.java")));
  } finally {
    process.env.PATH = oldPath;
  }
});

test("metasploit wrapper parses matching modules from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "msfconsole", `#!/bin/sh
echo "Matching Modules"
echo "exploit/windows/smb/ms17_010_eternalblue  2017-03-14  normal  MS17-010 EternalBlue SMB Remote Windows Kernel Pool Corruption"
echo "exploit/multi/http/struts2_content_type_ognl  2017-03-07  excellent  Apache Struts 2 Content-Type OGNL Injection"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "exploitation/metasploit"), "smb");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 modules/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.modules[0].module, "exploit/windows/smb/ms17_010_eternalblue");
    assert.match(result.data.modules[1].description, /Struts/);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("volatility wrapper parses plugin lines from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "vol", `#!/bin/sh
echo "Volatility 3 Framework 2.5.0"
echo "Kernel Base 0x1aa002000"
echo "DTB 0x1ad000"
echo "Symbols file:///tmp/symbols.json"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "incident-response/volatility"), "memory.raw");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /3 lines/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.lines.length, 3);
    assert.match(result.data.lines[0], /Kernel Base/);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wordlist generator mutates base words into a small wordlist", async () => {
  const modules = await discoverModules(root);
  const wordlist = findModule(modules, "lab/wordlist-generator");
  assert.ok(wordlist);
  const outcome = await runModule(root, wordlist, "test");
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.count, 12);
  for (const word of ["test", "Test", "7357", "test123", "test!", "test2024", "Test2024"]) {
    assert.ok(result.data.words.includes(word), word);
  }
  const multi = await runModule(root, wordlist, "cat,dog");
  const multiResults = JSON.parse(await readFile(multi.resultsPath, "utf8"));
  const multiResult = multiResults.events.find((event) => event.type === "result");
  assert.equal(multiResult.data.count, 24);
  const invalid = await runModule(root, wordlist, "");
  assert.equal(invalid.status, "failed");
});

test("ansible, trivy, dependency-check wrappers and markdown report are discovered", async () => {
  const modules = await discoverModules(root);
  for (const id of ["automation/ansible", "devsecops/trivy", "vuln-management/dependency-check"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
    assert.ok(found.manifest.external_tools?.length, id);
  }
  const report = findModule(modules, "reporting/markdown-report");
  assert.ok(report);
  assert.equal(report.manifest.kind, "native");
});

test("ansible wrapper parses PLAY RECAP from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "ansible-playbook", `#!/bin/sh
echo "PLAY [Test playbook] ***"
echo "PLAY RECAP ***"
echo "localhost                  : ok=3    changed=1    unreachable=0    failed=0    skipped=0    rescued=0    ignored=0"
echo "web01                      : ok=2    changed=0    unreachable=0    failed=1    skipped=0    rescued=0    ignored=0"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "automation/ansible"), "site.yml");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /1 failed, 1 changed/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.match(result.summary, /1 failed, 1 changed across 2 hosts/);
    assert.equal(result.data.hosts[0].host, "localhost");
    assert.equal(result.data.hosts[0].ok, 3);
    assert.equal(result.data.hosts[1].failed, 1);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("trivy wrapper parses JSON vulnerabilities from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "trivy", `#!/bin/sh
echo '{"Results":[{"Target":"package-lock.json","Vulnerabilities":[{"VulnerabilityID":"CVE-2021-44228","Severity":"CRITICAL","PkgName":"log4j-core","InstalledVersion":"2.14.0","Title":"Remote code execution"}]}]}'
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "devsecops/trivy"), ".");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /1 vulnerabilities/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.vulnerabilities[0].cve, "CVE-2021-44228");
    assert.equal(result.data.vulnerabilities[0].severity, "CRITICAL");
    assert.equal(result.data.by_severity.CRITICAL, 1);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("dependency-check wrapper parses the JSON report from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "dependency-check", `#!/bin/sh
outdir=""
while [ $# -gt 0 ]; do
  case "$1" in
    --out) outdir="$2"; shift 2;;
    *) shift;;
  esac
done
mkdir -p "$outdir"
echo '{"dependencies":[{"fileName":"app.jar","vulnerabilities":[{"name":"CVE-2021-44228","severity":"CRITICAL","description":"Remote code execution in Log4j"}]}]}' > "$outdir/dependency-check-report.json"
echo "Dependency-Check finished"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "vuln-management/dependency-check"), ".");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /1 vulnerabilities/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.vulnerabilities[0].cve, "CVE-2021-44228");
    assert.equal(result.data.vulnerabilities[0].file, "app.jar");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("markdown report builds a report from a results file", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "results.json");
  await writeFile(fixture, JSON.stringify({
    events: [
      { type: "result", summary: "Nmap found 3 open ports.", data: {} },
      { type: "result", summary: "Nikto found 2 findings.", data: {} },
      { type: "error", message: "oops" },
    ],
  }));
  const modules = await discoverModules(root);
  const report = findModule(modules, "reporting/markdown-report");
  assert.ok(report);
  const outcome = await runModule(root, report, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.results, 2);
  assert.equal(result.data.errors, 1);
  assert.match(result.data.markdown, /# Cantarella Report/);
  assert.match(result.data.markdown, /Nmap found 3 open ports/);
  assert.match(result.data.markdown, /Nikto found 2 findings/);
  assert.match(result.data.markdown, /oops/);
  const invalid = await runModule(root, report, path.join(dir, "missing.json"));
  assert.equal(invalid.status, "failed");
});

test("v1.9.0 wrappers are discovered", async () => {
  const modules = await discoverModules(root);
  for (const id of ["web/wpscan", "recon/amass", "password/hydra", "forensics/binwalk", "osint/theharvester", "network/masscan", "code-audit/bandit", "password/john", "web/dirsearch", "cloud/checkov"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
    assert.ok(found.manifest.external_tools?.length, id);
  }
});

test("wpscan wrapper parses JSON vulnerabilities from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "wpscan", `#!/bin/sh
echo '{"version":{"number":"6.4.1","vulnerabilities":[{"title":"WordPress 6.4.1 XSS","fixed_in":"6.4.2"}]},"main_theme":{},"plugins":{"contact-form-7":{"vulnerabilities":[{"title":"Contact Form 7 File Upload","fixed_in":"5.8"}]}}}'
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "web/wpscan"), "https://example.com");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.vulnerabilities.length, 2);
    assert.equal(result.data.version, "6.4.1");
    assert.deepEqual(result.data.plugins, ["contact-form-7"]);
    assert.equal(result.data.vulnerabilities[1].component, "plugin:contact-form-7");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("amass wrapper parses subdomains from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "amass", `#!/bin/sh
echo "www.example.com"
echo "api.example.com"
echo "mail.example.com"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "recon/amass"), "example.com");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /3 subdomains/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.deepEqual(result.data.subdomains, ["www.example.com", "api.example.com", "mail.example.com"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("hydra wrapper parses valid credentials from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "hydra", `#!/bin/sh
echo "[22][ssh] host: 192.168.1.10   login: admin   password: hunter2"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "password/hydra"), "192.168.1.10");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /1 valid credentials/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.credentials[0].login, "admin");
    assert.equal(result.data.credentials[0].password, "hunter2");
    assert.equal(result.data.credentials[0].port, 22);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("binwalk wrapper parses signatures from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "binwalk", `#!/bin/sh
echo "DECIMAL       HEXADECIMAL     DESCRIPTION"
echo "0             0x0             ELF, 64-bit LSB executable"
echo "1024          0x400           gzip compressed data"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "forensics/binwalk"), "firmware.bin");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 signatures/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.signatures[0].offset, 0);
    assert.match(result.data.signatures[0].description, /ELF/);
    assert.equal(result.data.signatures[1].offset, 1024);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("theharvester wrapper parses emails and hosts from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "theHarvester", `#!/bin/sh
echo "[*] Emails found:"
echo "alice@example.com"
echo "[*] Hosts found:"
echo "www.example.com"
echo "api.example.com"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "osint/theharvester"), "example.com");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.deepEqual(result.data.emails, ["alice@example.com"]);
    assert.deepEqual(result.data.hosts, ["www.example.com", "api.example.com"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("masscan wrapper parses open ports from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "masscan", `#!/bin/sh
echo "Discovered open port 80/tcp on 192.168.1.1"
echo "Discovered open port 443/tcp on 192.168.1.1"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "network/masscan"), "192.168.1.1");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 open ports/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.open_ports[0].port, 80);
    assert.equal(result.data.open_ports[1].port, 443);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("bandit wrapper parses JSON issues from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "bandit", `#!/bin/sh
echo '{"results":[{"test_id":"B105","test_name":"hardcoded_password_string","issue_severity":"LOW","issue_confidence":"MEDIUM","filename":"app.py","line_number":12,"issue_text":"Possible hardcoded password"},{"test_id":"B602","test_name":"subprocess_popen_with_shell_equals_true","issue_severity":"HIGH","issue_confidence":"HIGH","filename":"run.py","line_number":7,"issue_text":"subprocess call with shell=True"}]}'
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "code-audit/bandit"), "src");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 issues/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.findings[0].test_id, "B105");
    assert.equal(result.data.findings[1].severity, "HIGH");
    assert.equal(result.data.by_severity.HIGH, 1);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("john wrapper parses cracked passwords from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "john", `#!/bin/sh
echo "Loaded 2 password hashes with 2 different salts"
echo "hunter2          (alice)"
echo "Session completed"
echo "2 password hashes cracked, 0 left"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "password/john"), "hashes.txt");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.cracked, 2);
    assert.equal(result.data.credentials[0].password, "hunter2");
    assert.equal(result.data.credentials[0].user, "alice");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("dirsearch wrapper parses found paths from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "dirsearch", `#!/bin/sh
echo "[12:00:00] 200 -  123B  - /admin/"
echo "[12:00:01] 403 -  456B  - /config/"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "web/dirsearch"), "https://example.com");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 paths/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.paths[0].status, 200);
    assert.equal(result.data.paths[0].path, "/admin/");
    assert.equal(result.data.paths[1].status, 403);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("checkov wrapper parses JSON check results from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "checkov", `#!/bin/sh
echo '{"results":{"passed_checks":[{"check_id":"CKV_AWS_1","check_name":"S3 encryption","file_path":"main.tf","resource":"aws_s3_bucket.data"}],"failed_checks":[{"check_id":"CKV_AWS_2","check_name":"S3 public access","file_path":"main.tf","resource":"aws_s3_bucket.data"}]}}'
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "cloud/checkov"), "infra");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.failed, 1);
    assert.equal(result.data.passed, 1);
    assert.equal(result.data.failed_checks[0].check_id, "CKV_AWS_2");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("v1.11.0 modules are discovered", async () => {
  const modules = await discoverModules(root);
  for (const id of ["web/gobuster", "recon/assetfinder", "network/ssh-audit", "cloud/kube-bench", "code-audit/flawfinder", "bug-bounty/gau", "forensics/sleuthkit-fls"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
    assert.ok(found.manifest.external_tools?.length, id);
  }
  for (const id of ["threat-intel/otx", "lab/url-parser", "incident-response/log-parser"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "native");
  }
});

test("gobuster wrapper parses found paths from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "gobuster", `#!/bin/sh
echo "/admin (Status: 200) [Size: 1234]"
echo "/login (Status: 302) [Size: 0]"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "web/gobuster"), "https://example.com");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 paths/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.paths[0].path, "/admin");
    assert.equal(result.data.paths[0].status, 200);
    assert.equal(result.data.paths[1].status, 302);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("assetfinder wrapper parses subdomains from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "assetfinder", `#!/bin/sh
echo "www.example.com"
echo "api.example.com"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "recon/assetfinder"), "example.com");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 subdomains/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.deepEqual(result.data.subdomains, ["www.example.com", "api.example.com"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("ssh-audit wrapper parses JSON recommendations from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "ssh-audit", `#!/bin/sh
echo '{"banner":"SSH-2.0-OpenSSH_8.9","grade":"B","recommendations":["disable ssh-rsa","enable ed25519"]}'
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "network/ssh-audit"), "example.com:22");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 recommendations/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.banner, "SSH-2.0-OpenSSH_8.9");
    assert.equal(result.data.grade, "B");
    assert.deepEqual(result.data.recommendations, ["disable ssh-rsa", "enable ed25519"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("kube-bench wrapper parses check results from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "kube-bench", `#!/bin/sh
echo "[PASS] 1.1.1 Ensure that the API server pod specification file permissions are set to 644 or more restrictive"
echo "[FAIL] 1.2.1 Ensure that the --anonymous-auth argument is set to false"
echo "[PASS] 1.2.2 Ensure that the --basic-auth-file argument is not set"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "cloud/kube-bench"), "master");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.passed, 2);
    assert.equal(result.data.failed, 1);
    assert.equal(result.data.checks[1].id, "1.2.1");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("flawfinder wrapper parses risky calls from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "flawfinder", `#!/bin/sh
echo "app.c:42: [3] (buffer) strcpy: Does not check for buffer overflows"
echo "app.c:77: [2] (format) printf: If format strings can be influenced by an attacker"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "code-audit/flawfinder"), "src");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 risky calls/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.findings[0].file, "app.c");
    assert.equal(result.data.findings[0].line, 42);
    assert.equal(result.data.findings[0].level, 3);
    assert.equal(result.data.findings[1].category, "format");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("otx lookup checks pulses through a local stub and needs an API key", async () => {
  const http = await import("node:http");
  const server = http.createServer((request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({
      pulse_info: {
        count: 2,
        pulses: [{ name: "Mirai Botnet" }, { name: "Log4j Exploitation" }],
      },
    }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const oldKey = process.env.CANTA_OTX_API_KEY;
  const oldUrl = process.env.CANTA_OTX_API_URL;
  process.env.CANTA_OTX_API_KEY = "test-key";
  process.env.CANTA_OTX_API_URL = base;
  try {
    const modules = await discoverModules(root);
    const otx = findModule(modules, "threat-intel/otx");
    assert.ok(otx);
    const outcome = await runModule(root, otx, "8.8.8.8");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /2 pulses/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.match(result.summary, /2 OTX pulses/);
    assert.equal(result.data.type, "IPv4");
    assert.deepEqual(result.data.pulse_names, ["Mirai Botnet", "Log4j Exploitation"]);
  } finally {
    if (oldKey === undefined) delete process.env.CANTA_OTX_API_KEY;
    else process.env.CANTA_OTX_API_KEY = oldKey;
    if (oldUrl === undefined) delete process.env.CANTA_OTX_API_URL;
    else process.env.CANTA_OTX_API_URL = oldUrl;
    await new Promise((resolve) => server.close(resolve));
  }
  const modules = await discoverModules(root);
  const otx = findModule(modules, "threat-intel/otx");
  const noKey = await runModule(root, otx, "8.8.8.8");
  assert.equal(noKey.status, "failed");
});

test("url parser splits a URL into its components", async () => {
  const modules = await discoverModules(root);
  const parser = findModule(modules, "lab/url-parser");
  assert.ok(parser);
  const outcome = await runModule(root, parser, "https://example.com:8080/a/b?x=1&y=2#frag");
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.scheme, "https");
  assert.equal(result.data.host, "example.com");
  assert.equal(result.data.port, 8080);
  assert.equal(result.data.path, "/a/b");
  assert.deepEqual(result.data.query, { x: "1", y: "2" });
  assert.equal(result.data.fragment, "frag");
  const invalid = await runModule(root, parser, "not a url");
  assert.equal(invalid.status, "failed");
});

test("gau wrapper parses archived URLs from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "gau", `#!/bin/sh
echo "https://example.com/"
echo "https://example.com/robots.txt"
echo "https://example.com/sitemap.xml"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "bug-bounty/gau"), "example.com");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /3 archived URLs/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.deepEqual(result.data.urls, ["https://example.com/", "https://example.com/robots.txt", "https://example.com/sitemap.xml"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("fls wrapper parses disk image entries from a fake binary", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "fls", `#!/bin/sh
echo "r/r 1234:  secret.txt"
echo "d/d 1235:  documents"
echo "r/r 1236:  photo.jpg"
`);
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "forensics/sleuthkit-fls"), "disk.img");
    assert.equal(outcome.status, "completed");
    assert.match(outcome.summary, /3 entries/);
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.entries[0].name, "secret.txt");
    assert.equal(result.data.entries[0].inode, 1234);
    assert.equal(result.data.entries[1].type, "d/d");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("log parser turns access log lines into structured entries", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "access.log");
  await writeFile(fixture, [
    '127.0.0.1 - - [10/Oct/2024:13:55:36 +0000] "GET /index.html HTTP/1.1" 200 1234',
    '127.0.0.1 - - [10/Oct/2024:13:56:01 +0000] "GET /missing HTTP/1.1" 404 0',
    '10.0.0.5 - - [10/Oct/2024:13:57:10 +0000] "POST /login HTTP/1.1" 500 512',
    "this line is not a log entry",
    "",
  ].join("\n"));
  const modules = await discoverModules(root);
  const parser = findModule(modules, "incident-response/log-parser");
  assert.ok(parser);
  const outcome = await runModule(root, parser, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.total, 3);
  assert.equal(result.data.by_status["2xx"], 1);
  assert.equal(result.data.by_status["4xx"], 1);
  assert.equal(result.data.by_status["5xx"], 1);
  assert.equal(result.data.entries[0].method, "GET");
  assert.equal(result.data.entries[2].path, "/login");
  const invalid = await runModule(root, parser, path.join(dir, "missing.log"));
  assert.equal(invalid.status, "failed");
});

test("wrapper-ldapsearch parses rootDSE attributes", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "ldapsearch");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '# extended LDIF' '# search result' 'dn:' 'namingContexts: dc=example,dc=com' 'supportedSASLMechanisms: GSSAPI' 'supportedSASLMechanisms: DIGEST-MD5' 'result: 0 Success'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "internal/ldapsearch"), "10.0.0.1");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.attributes.length, 3);
    assert.equal(result.data.attributes[0].key, "namingContexts");
    assert.equal(result.data.attributes[1].value, "GSSAPI");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("reporting/csv-export converts results to CSV", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "results.json");
  await writeFile(fixture, JSON.stringify({ events: [
    { type: "result", summary: "Nmap found 3 open ports.", data: { target: "example.com" } },
    { type: "error", message: "oops" },
  ] }));
  const modules = await discoverModules(root);
  const csvExport = findModule(modules, "reporting/csv-export");
  const outcome = await runModule(root, csvExport, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.rows, 2);
  assert.match(result.data.csv, /"result","Nmap found 3 open ports.","example.com"/);
  assert.match(result.data.csv, /"error","oops",""/);
  const missing = await runModule(root, csvExport, path.join(dir, "missing.json"));
  assert.equal(missing.status, "failed");
});

test("wrapper-terraform parses the plan counts", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "terraform");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'Terraform will perform the following actions:' 'Plan: 2 to add, 1 to change, 0 to destroy.'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "automation/terraform"), dir);
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.add, 2);
    assert.equal(result.data.change, 1);
    assert.equal(result.data.destroy, 0);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("api/robots-checker parses disallow and sitemaps", async () => {
  const http = await import("node:http");
  const server = http.createServer((request, response) => {
    if (request.url === "/robots.txt") {
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("User-agent: *\nDisallow: /admin\nDisallow: /private\nAllow: /public\nSitemap: https://example.com/sitemap.xml\n");
    } else {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const modules = await discoverModules(root);
    const robots = findModule(modules, "api/robots-checker");
    const outcome = await runModule(root, robots, base);
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.exists, true);
    assert.deepEqual(result.data.disallow, ["/admin", "/private"]);
    assert.deepEqual(result.data.allow, ["/public"]);
    assert.deepEqual(result.data.sitemaps, ["https://example.com/sitemap.xml"]);
    const missing = await runModule(root, robots, `${base}/nope`);
    assert.equal(missing.status, "completed");
    const missingResults = JSON.parse(await readFile(missing.resultsPath, "utf8"));
    const missingResult = missingResults.events.find((event) => event.type === "result");
    assert.equal(missingResult.data.exists, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("osint/shodan returns ports from the stub API", async () => {
  const http = await import("node:http");
  const server = http.createServer((request, response) => {
    if (request.url.startsWith("/shodan/host/8.8.8.8")) {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ ip_str: "8.8.8.8", org: "Google LLC", os: "Linux", ports: [53, 443], data: [{ port: 53, product: "DNS", transport: "udp" }] }));
    } else {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const oldKey = process.env.CANTA_SHODAN_API_KEY;
  const oldUrl = process.env.CANTA_SHODAN_API_URL;
  process.env.CANTA_SHODAN_API_KEY = "test-key";
  process.env.CANTA_SHODAN_API_URL = base;
  try {
    const modules = await discoverModules(root);
    const shodan = findModule(modules, "osint/shodan");
    const outcome = await runModule(root, shodan, "8.8.8.8");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.deepEqual(result.data.ports, [53, 443]);
    assert.equal(result.data.org, "Google LLC");
  } finally {
    if (oldKey === undefined) delete process.env.CANTA_SHODAN_API_KEY;
    else process.env.CANTA_SHODAN_API_KEY = oldKey;
    if (oldUrl === undefined) delete process.env.CANTA_SHODAN_API_URL;
    else process.env.CANTA_SHODAN_API_URL = oldUrl;
    await new Promise((resolve) => server.close(resolve));
  }
  const modules = await discoverModules(root);
  const noKey = await runModule(root, findModule(modules, "osint/shodan"), "8.8.8.8");
  assert.equal(noKey.status, "failed");
});

test("wrapper-reaver parses the recovered PSK", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "reaver");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' \"[+] AP SSID: 'TestWiFi'\" \"[+] WPS PIN: '12345670'\" \"[+] WPA PSK: 'hunter2secret'\"\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "wireless/reaver"), "AA:BB:CC:DD:EE:FF");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.cracked, true);
    assert.equal(result.data.ssid, "TestWiFi");
    assert.equal(result.data.pin, "12345670");
    assert.equal(result.data.psk, "hunter2secret");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-mobsfscan parses the JSON findings", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "mobsfscan");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '{\"results\": [{\"title\": \"Insecure RNG\", \"severity\": \"WARNING\", \"file\": \"app.java\"}, {\"title\": \"Hardcoded secret\", \"severity\": \"ERROR\", \"file\": \"config.java\"}]}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "mobile/mobsfscan"), "/tmp/app");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.total, 2);
    assert.equal(result.data.by_severity.ERROR, 1);
    assert.equal(result.data.findings[0].title, "Insecure RNG");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("vuln-management/openvas-import parses the XML results", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "report.xml");
  await writeFile(fixture, `<report><results><result><host>10.0.0.1</host><port>443/tcp</port><severity>7.5</severity><nvt oid="1.2.3"><name>SSL Medium Strength Cipher Suites</name></nvt><description>desc</description></result><result><host>10.0.0.1</host><port>22/tcp</port><severity>2.1</severity><nvt oid="1.2.4"><name>SSH Weak Algorithms</name></nvt><description>desc</description></result></results></report>`);
  const modules = await discoverModules(root);
  const openvas = findModule(modules, "vuln-management/openvas-import");
  const outcome = await runModule(root, openvas, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.total, 2);
  assert.deepEqual(result.data.hosts, ["10.0.0.1"]);
  assert.equal(result.data.findings[0].severity, "high");
  assert.equal(result.data.findings[1].name, "SSH Weak Algorithms");
  const invalid = await runModule(root, openvas, path.join(dir, "missing.xml"));
  assert.equal(invalid.status, "failed");
});

test("wrapper-osquery returns the JSON rows", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "osqueryi");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '[{\"hostname\": \"test\", \"version\": \"1.0\"}]'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "blue-team/osquery"), "SELECT hostname, version FROM os_version;");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.rows, 1);
    assert.equal(result.data.results[0].hostname, "test");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("threat-intel/urlhaus reports a listed URL", async () => {
  const http = await import("node:http");
  const server = http.createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      response.writeHead(200, { "content-type": "application/json" });
      if (body.includes("evil.example.com")) {
        response.end(JSON.stringify({ query_status: "ok", threat: "malware_download" }));
      } else {
        response.end(JSON.stringify({ query_status: "no_results" }));
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const oldUrl = process.env.CANTA_URLHAUS_API_URL;
  process.env.CANTA_URLHAUS_API_URL = base;
  try {
    const modules = await discoverModules(root);
    const urlhaus = findModule(modules, "threat-intel/urlhaus");
    const listed = await runModule(root, urlhaus, "https://evil.example.com/x");
    assert.equal(listed.status, "completed");
    const listedResults = JSON.parse(await readFile(listed.resultsPath, "utf8"));
    const listedResult = listedResults.events.find((event) => event.type === "result");
    assert.equal(listedResult.data.listed, true);
    assert.equal(listedResult.data.threat, "malware_download");
    const clean = await runModule(root, urlhaus, "https://example.com/");
    assert.equal(clean.status, "completed");
    const cleanResults = JSON.parse(await readFile(clean.resultsPath, "utf8"));
    const cleanResult = cleanResults.events.find((event) => event.type === "result");
    assert.equal(cleanResult.data.listed, false);
  } finally {
    if (oldUrl === undefined) delete process.env.CANTA_URLHAUS_API_URL;
    else process.env.CANTA_URLHAUS_API_URL = oldUrl;
    await new Promise((resolve) => server.close(resolve));
  }
});

test("discovery finds the v1.12.0 modules", async () => {
  const modules = await discoverModules(root);
  for (const id of ["internal/ldapsearch", "automation/terraform", "wireless/reaver", "mobile/mobsfscan", "blue-team/osquery"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
  }
  for (const id of ["reporting/csv-export", "api/robots-checker", "osint/shodan", "vuln-management/openvas-import", "threat-intel/urlhaus"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "native");
  }
  assert.ok(modules.length >= 94, `expected at least 94 modules, got ${modules.length}`);
});

test("wrapper-xsstrike reports vulnerable reflections", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "xsstrike");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '[+] Vulnerable webpage: http://example.com/?q=x' '[+] Payload: <script>alert(1)</script>'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "web/xsstrike"), "http://example.com/?q=x");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.vulnerable, true);
    assert.equal(result.data.findings.length, 1);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("api/graphql-checker detects enabled introspection", async () => {
  const http = await import("node:http");
  const server = http.createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      response.writeHead(200, { "content-type": "application/json" });
      if (request.url === "/graphql" && body.includes("__schema")) {
        response.end(JSON.stringify({ data: { __schema: { types: [{ name: "Query" }, { name: "User" }, { name: "String" }] } } }));
      } else {
        response.end(JSON.stringify({ errors: [{ message: "Cannot query field" }] }));
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const modules = await discoverModules(root);
    const checker = findModule(modules, "api/graphql-checker");
    const outcome = await runModule(root, checker, base);
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.introspection, true);
    assert.equal(result.data.types, 3);
    assert.deepEqual(result.data.type_names, ["Query", "User", "String"]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("recon/crtsh lists subdomains from the stub API", async () => {
  const http = await import("node:http");
  const server = http.createServer((request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify([
      { name_value: "example.com\nwww.example.com" },
      { name_value: "*.api.example.com" },
    ]));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const oldUrl = process.env.CANTA_CRTSH_API_URL;
  process.env.CANTA_CRTSH_API_URL = base;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "recon/crtsh"), "example.com");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.certificates, 2);
    assert.deepEqual(result.data.subdomains, ["api.example.com", "example.com", "www.example.com"]);
  } finally {
    if (oldUrl === undefined) delete process.env.CANTA_CRTSH_API_URL;
    else process.env.CANTA_CRTSH_API_URL = oldUrl;
    await new Promise((resolve) => server.close(resolve));
  }
});

test("wrapper-brakeman parses the JSON warnings", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "brakeman");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '{\"warnings\": [{\"warning_type\": \"SQL Injection\", \"message\": \"Possible SQL injection\", \"file\": \"app/models/user.rb\", \"line\": 12, \"confidence\": \"High\"}, {\"warning_type\": \"Cross-Site Scripting\", \"message\": \"Unescaped output\", \"file\": \"app/views/x.erb\", \"line\": 5, \"confidence\": \"Medium\"}]}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "code-audit/brakeman"), "/tmp/rails-app");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.total, 2);
    assert.equal(result.data.by_confidence.High, 1);
    assert.equal(result.data.warnings[0].type, "SQL Injection");
    assert.equal(result.data.warnings[0].line, 12);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-kubectl counts pods by namespace", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "kubectl");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '{\"items\": [{\"metadata\": {\"namespace\": \"default\", \"name\": \"web-1\"}, \"status\": {\"phase\": \"Running\"}}, {\"metadata\": {\"namespace\": \"kube-system\", \"name\": \"coredns-1\"}, \"status\": {\"phase\": \"Running\"}}, {\"metadata\": {\"namespace\": \"default\", \"name\": \"db-1\"}, \"status\": {\"phase\": \"Pending\"}}]}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "cloud/kubectl"), "all-namespaces");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.pods, 3);
    assert.equal(result.data.by_namespace.default, 2);
    assert.equal(result.data.by_phase.Running, 2);
    assert.equal(result.data.by_phase.Pending, 1);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-snyk parses the JSON vulnerabilities", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "snyk");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '{\"vulnerabilities\": [{\"id\": \"SNYK-JS-LODASH-1018905\", \"title\": \"Prototype Pollution\", \"severity\": \"high\", \"packageName\": \"lodash\"}, {\"id\": \"SNYK-JS-MINIMIST-559764\", \"title\": \"Prototype Pollution\", \"severity\": \"low\", \"packageName\": \"minimist\"}]}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "devsecops/snyk"), "/tmp/app");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.total, 2);
    assert.equal(result.data.by_severity.high, 1);
    assert.equal(result.data.vulnerabilities[0].package, "lodash");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-yara parses rule matches", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "yara");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'Mirai_Botnet /tmp/sample.bin' 'Suspicious_Strings /tmp/sample.bin'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "forensics/yara"), "/tmp/sample.bin");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.matches.length, 2);
    assert.equal(result.data.matches[0].rule, "Mirai_Botnet");
    assert.equal(result.data.matches[1].file, "/tmp/sample.bin");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-chkrootkit reports infected checks", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "chkrootkit");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' \"Checking 'ifconfig'... INFECTED\" \"Checking 'ls'... not infected\" \"Checking 'ps'... INFECTED\"\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "incident-response/chkrootkit"), "localhost");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.clean, false);
    assert.equal(result.data.infected.length, 2);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-cewl collects words from a site", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "cewl");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'password' 'admin' 'welcome'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "password/cewl"), "http://example.com/");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.words, 3);
    assert.deepEqual(result.data.sample, ["password", "admin", "welcome"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-arp-scan lists live hosts", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "arp-scan");
  await writeFile(fake, "#!/bin/sh\nprintf '%b\\n' 'Interface: eth0, type: EN10MB, MAC: aa:bb:cc:dd:ee:ff' '192.168.1.1\\taa:bb:cc:dd:ee:01\\tRouter Inc' '192.168.1.5\\taa:bb:cc:dd:ee:05\\tPhone Co' '2 packets received by filter, 0 packets dropped by kernel'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "network/arp-scan"), "192.168.1.0/24");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.hosts.length, 2);
    assert.equal(result.data.hosts[0].ip, "192.168.1.1");
    assert.equal(result.data.hosts[1].vendor, "Phone Co");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("discovery finds the v1.13.0 modules", async () => {
  const modules = await discoverModules(root);
  for (const id of ["web/xsstrike", "code-audit/brakeman", "cloud/kubectl", "devsecops/snyk", "forensics/yara", "incident-response/chkrootkit", "password/cewl", "network/arp-scan"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
  }
  for (const id of ["api/graphql-checker", "recon/crtsh"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "native");
  }
  assert.ok(modules.length >= 104, `expected at least 104 modules, got ${modules.length}`);
});

test("api/soap-checker detects a SOAP envelope", async () => {
  const http = await import("node:http");
  const server = http.createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/xml" });
    if (request.url === "/soap") {
      response.end('<?xml version="1.0"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><Result>ok</Result></soap:Body></soap:Envelope>');
    } else {
      response.end('<?xml version="1.0"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><soap:Fault><faultstring>bad request</faultstring></soap:Fault></soap:Body></soap:Envelope>');
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const modules = await discoverModules(root);
    const checker = findModule(modules, "api/soap-checker");
    const outcome = await runModule(root, checker, `${base}/soap`);
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.soap, true);
    assert.equal(result.data.fault, false);
    const fault = await runModule(root, checker, `${base}/fault`);
    assert.equal(fault.status, "completed");
    const faultResults = JSON.parse(await readFile(fault.resultsPath, "utf8"));
    const faultResult = faultResults.events.find((event) => event.type === "result");
    assert.equal(faultResult.data.fault, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("wrapper-sublist3r lists subdomains", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "sublist3r");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'Sublist3r v1.0' 'www.example.com' 'api.example.com' 'mail.example.com' 'Total Unique Subdomains Found: 3'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "recon/sublist3r"), "example.com");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.deepEqual(result.data.subdomains, ["api.example.com", "mail.example.com", "www.example.com"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-gosec parses the JSON issues", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "gosec");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '{\"Issues\": [{\"rule_id\": \"G101\", \"severity\": \"HIGH\", \"confidence\": \"HIGH\", \"details\": \"Potential hardcoded credentials\", \"file\": \"main.go\", \"line\": \"42\"}, {\"rule_id\": \"G304\", \"severity\": \"MEDIUM\", \"confidence\": \"HIGH\", \"details\": \"Potential file inclusion\", \"file\": \"util.go\", \"line\": \"7\"}]}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "code-audit/gosec"), "/tmp/go-app");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.total, 2);
    assert.equal(result.data.by_severity.HIGH, 1);
    assert.equal(result.data.issues[0].rule, "G101");
    assert.equal(result.data.issues[1].file, "util.go");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-terrascan parses the JSON violations", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "terrascan");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '{\"results\": {\"violations\": [{\"rule_name\": \"s3PublicAccess\", \"severity\": \"HIGH\", \"description\": \"S3 bucket allows public access\", \"resource_name\": \"aws_s3_bucket.data\"}, {\"rule_name\": \"openSecurityGroup\", \"severity\": \"MEDIUM\", \"description\": \"Security group open to the world\", \"resource_name\": \"aws_security_group.web\"}]}}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "cloud/terrascan"), "/tmp/terraform");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.total, 2);
    assert.equal(result.data.by_severity.HIGH, 1);
    assert.equal(result.data.violations[0].rule, "s3PublicAccess");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-hadolint parses the JSON findings", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "hadolint");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '[{\"line\": 3, \"code\": \"DL3008\", \"level\": \"warning\", \"message\": \"Pin versions in apt-get install\"}, {\"line\": 7, \"code\": \"DL3025\", \"level\": \"error\", \"message\": \"Use arguments JSON notation for CMD\"}]'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "devsecops/hadolint"), "/tmp/Dockerfile");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.total, 2);
    assert.equal(result.data.by_level.error, 1);
    assert.equal(result.data.findings[0].code, "DL3008");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-pdf-parser counts objects and flags JS", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "pdf-parser.py");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'obj 1 0' ' Type: /Catalog' 'obj 2 0' ' Type: /Pages' 'obj 3 0' ' Type: /Action' '  /S: /JavaScript' '  /JS: (app.alert)'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "forensics/pdf-parser"), "/tmp/doc.pdf");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.objects, 3);
    assert.ok(result.data.suspicious.includes("/JS"));
    assert.ok(result.data.suspicious.includes("/JavaScript"));
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-rkhunter reports warnings", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "rkhunter");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '[ ok ] Checking system binaries' 'Warning: Suspicious file /tmp/suspect found' '[ ok ] Checking network interfaces' 'Warning: Hidden file /dev/.hidden found'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "incident-response/rkhunter"), "localhost");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.warnings.length, 2);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-medusa parses found accounts", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "medusa");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'ACCOUNT CHECK: [ssh] Host: 10.0.0.1 (1 of 1, 0 complete) User: root Password: wrong [FAILED]' 'ACCOUNT FOUND: [ssh] Host: 10.0.0.1 User: root Password: hunter2 [SUCCESS]'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "password/medusa"), "10.0.0.1");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.accounts.length, 1);
    assert.equal(result.data.accounts[0].user, "root");
    assert.equal(result.data.accounts[0].password, "hunter2");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-onesixtyone lists SNMP hosts", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "onesixtyone");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '192.168.1.1 [public] Linux 5.10' '192.168.1.2 [public] Cisco IOS'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "network/onesixtyone"), "192.168.1.0/24");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.hosts.length, 2);
    assert.equal(result.data.hosts[0].ip, "192.168.1.1");
    assert.equal(result.data.hosts[1].community, "public");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("threat-intel/greynoise flags a noisy IP", async () => {
  const http = await import("node:http");
  const server = http.createServer((request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    if (request.url.includes("1.2.3.4")) {
      response.end(JSON.stringify({ ip: "1.2.3.4", noise: true, riot: false, classification: "malicious", name: "Unknown" }));
    } else {
      response.end(JSON.stringify({ ip: "8.8.8.8", noise: false, riot: true, classification: "benign", name: "Google Public DNS" }));
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const oldUrl = process.env.CANTA_GREYNOISE_API_URL;
  process.env.CANTA_GREYNOISE_API_URL = base;
  try {
    const modules = await discoverModules(root);
    const greynoise = findModule(modules, "threat-intel/greynoise");
    const noisy = await runModule(root, greynoise, "1.2.3.4");
    assert.equal(noisy.status, "completed");
    const noisyResults = JSON.parse(await readFile(noisy.resultsPath, "utf8"));
    const noisyResult = noisyResults.events.find((event) => event.type === "result");
    assert.equal(noisyResult.data.noise, true);
    assert.equal(noisyResult.data.classification, "malicious");
    const clean = await runModule(root, greynoise, "8.8.8.8");
    assert.equal(clean.status, "completed");
    const cleanResults = JSON.parse(await readFile(clean.resultsPath, "utf8"));
    const cleanResult = cleanResults.events.find((event) => event.type === "result");
    assert.equal(cleanResult.data.noise, false);
    assert.equal(cleanResult.data.riot, true);
  } finally {
    if (oldUrl === undefined) delete process.env.CANTA_GREYNOISE_API_URL;
    else process.env.CANTA_GREYNOISE_API_URL = oldUrl;
    await new Promise((resolve) => server.close(resolve));
  }
});

test("discovery finds the v1.14.0 modules", async () => {
  const modules = await discoverModules(root);
  for (const id of ["recon/sublist3r", "code-audit/gosec", "cloud/terrascan", "devsecops/hadolint", "forensics/pdf-parser", "incident-response/rkhunter", "password/medusa", "network/onesixtyone"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
  }
  for (const id of ["api/soap-checker", "threat-intel/greynoise"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "native");
  }
  assert.ok(modules.length >= 114, `expected at least 114 modules, got ${modules.length}`);
});

test("wrapper-routersploit reports a vulnerable target", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "rsf.py");
  await writeFile(fake, "#!/bin/sh\ncat > /dev/null\nprintf '%s\\n' '[*] 192.168.1.1 is vulnerable' '[+] Exploit completed'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "exploitation/routersploit"), "192.168.1.1");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.vulnerable, true);
    assert.equal(result.data.findings.length, 1);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("api/websocket-checker detects an upgrade", async () => {
  const http = await import("node:http");
  const server = http.createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/plain" });
    response.end("hello");
  });
  server.on("upgrade", (request, socket) => {
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=\r\n\r\n");
    socket.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const modules = await discoverModules(root);
    const checker = findModule(modules, "api/websocket-checker");
    const outcome = await runModule(root, checker, base);
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.websocket, true);
    assert.equal(result.data.status, 101);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("wrapper-dnsrecon parses DNS records", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "dnsrecon");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '[*] A example.com 93.184.216.34' '[*] MX example.com mail.example.com' '[*] TXT example.com v=spf1 -all'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "recon/dnsrecon"), "example.com");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.records.length, 3);
    assert.equal(result.data.records[0].type, "A");
    assert.equal(result.data.records[1].value, "mail.example.com");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-shellcheck parses the JSON comments", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "shellcheck");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '{\"comments\": [{\"line\": 3, \"column\": 1, \"level\": \"warning\", \"code\": \"SC2086\", \"message\": \"Double quote to prevent globbing\"}, {\"line\": 9, \"column\": 5, \"level\": \"error\", \"code\": \"SC2154\", \"message\": \"var is referenced but not assigned\"}]}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "code-audit/shellcheck"), "/tmp/script.sh");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.total, 2);
    assert.equal(result.data.by_level.error, 1);
    assert.equal(result.data.comments[0].code, "SC2086");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-docker-bench counts warnings and passes", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "docker-bench-security");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '[INFO] 1.1.1 Ensure a separate partition for containers' '[WARN] 1.2.1 Ensure the container host is hardened' '[PASS] 2.1 Ensure network traffic is restricted' '[WARN] 3.1 Ensure the Docker daemon is running as a separate user'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "cloud/docker-bench"), "localhost");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.warnings.length, 2);
    assert.equal(result.data.passes, 1);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-detect-secrets parses the JSON secrets", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "detect-secrets");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '{\"results\": {\"config.py\": [{\"type\": \"AWS Access Key\", \"hashed_secret\": \"abc123\", \"line_number\": 4}], \"app.py\": [{\"type\": \"Private Key\", \"hashed_secret\": \"def456\", \"line_number\": 12}]}}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "devsecops/detect-secrets"), "/tmp/app");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.total, 2);
    assert.equal(result.data.secrets[0].type, "AWS Access Key");
    assert.equal(result.data.secrets[1].file, "app.py");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-file-type reports the file description", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "file");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'PNG image data, 100 x 100, 8-bit/color RGB'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "forensics/file-type"), "/tmp/image.png");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.type, "PNG image data, 100 x 100, 8-bit/color RGB");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-sysdig captures events", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "sysdig");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'sshd open' 'nginx read'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "incident-response/sysdig"), "localhost");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.events.length, 2);
    assert.equal(result.data.events[0], "sshd open");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-crunch generates words", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "crunch");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'a' 'b' 'c' 'aa' 'ab'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "password/crunch"), "abc");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.words, 5);
    assert.deepEqual(result.data.sample, ["a", "b", "c", "aa", "ab"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-snmpwalk parses OID entries", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "snmpwalk");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'SNMPv2-MIB::sysDescr.0 = STRING: Linux router 5.10' 'SNMPv2-MIB::sysName.0 = STRING: router-01'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "network/snmpwalk"), "192.168.1.1");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.entries.length, 2);
    assert.equal(result.data.entries[0].oid, "SNMPv2-MIB::sysDescr.0");
    assert.equal(result.data.entries[1].value, "router-01");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("discovery finds the v1.15.0 modules", async () => {
  const modules = await discoverModules(root);
  for (const id of ["exploitation/routersploit", "recon/dnsrecon", "code-audit/shellcheck", "cloud/docker-bench", "devsecops/detect-secrets", "forensics/file-type", "incident-response/sysdig", "password/crunch", "network/snmpwalk"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
  }
  for (const id of ["api/websocket-checker"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "native");
  }
  assert.ok(modules.length >= 124, `expected at least 124 modules, got ${modules.length}`);
});

test("wrapper-ansible-lint parses the JSON findings", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "ansible-lint");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '[{\"filename\": \"playbook.yml\", \"line\": 5, \"tag\": \"name[prefix]\", \"severity\": \"VERY_HIGH\", \"message\": \"All tasks should be named\"}, {\"filename\": \"playbook.yml\", \"line\": 12, \"tag\": \"fqcn[action]\", \"severity\": \"HIGH\", \"message\": \"Use FQCN for module actions\"}]'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "automation/ansible-lint"), "/tmp/playbook.yml");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.total, 2);
    assert.equal(result.data.by_severity.HIGH, 1);
    assert.equal(result.data.findings[0].tag, "name[prefix]");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-vagrant lists machines", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "vagrant");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '1770000000,default,state,running' '1770000001,db,state,poweroff'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "automation/vagrant"), "localhost");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.machines.length, 2);
    assert.equal(result.data.machines[0].name, "default");
    assert.equal(result.data.machines[1].state, "poweroff");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-searchsploit parses exploit rows", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "searchsploit");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'Exploit Title | Path' '----------------------------------------------------------------------' 'Apache 2.4.49 RCE | exploits/linux/remote/50447.py' 'WordPress 5.8 XSS | exploits/php/webapps/50211.txt'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "exploitation/searchsploit"), "apache");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.exploits.length, 2);
    assert.equal(result.data.exploits[0].title, "Apache 2.4.49 RCE");
    assert.equal(result.data.exploits[1].path, "exploits/php/webapps/50211.txt");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-linpeas lists interesting sections", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "linpeas.sh");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '[+] SUID binaries' '[+] Writable files in PATH' 'some plain output' '[+] Cron jobs'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "exploitation/linpeas"), "localhost");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.sections.length, 3);
    assert.equal(result.data.sections[0], "SUID binaries");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-smbclient lists shares", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "smbclient");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'Sharename Type Comment' '--------- ---- -------' 'data Disk Shared data' 'print$ Printer Default printer' 'IPC$ IPC IPC Service'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "internal/smbclient"), "192.168.1.10");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.shares.length, 3);
    assert.equal(result.data.shares[0].name, "data");
    assert.equal(result.data.shares[1].type, "Printer");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-enum4linux lists users and groups", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "enum4linux");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'user:[admin] rid:[0x1f4]' 'user:[guest] rid:[0x1f5]' 'group:[Administrators] rid:[0x220]' 'group:[Users] rid:[0x221]'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "internal/enum4linux"), "192.168.1.10");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.deepEqual(result.data.users, ["admin", "guest"]);
    assert.deepEqual(result.data.groups, ["Administrators", "Users"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("reporting/html-report builds an HTML page", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "results.json");
  await writeFile(fixture, JSON.stringify({ module: { id: "network/nmap" }, events: [
    { type: "result", summary: "Nmap found 3 open ports.", data: { target: "example.com" } },
    { type: "error", message: "oops" },
  ] }));
  const modules = await discoverModules(root);
  const htmlReport = findModule(modules, "reporting/html-report");
  const outcome = await runModule(root, htmlReport, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.events, 2);
  assert.match(result.data.html, /<table>/);
  assert.match(result.data.html, /Nmap found 3 open ports\./);
  assert.match(result.data.html, /network\/nmap/);
  const missing = await runModule(root, htmlReport, path.join(dir, "missing.json"));
  assert.equal(missing.status, "failed");
});

test("reporting/sarif-export builds a SARIF document", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "results.json");
  await writeFile(fixture, JSON.stringify({ module: { id: "network/nmap" }, events: [
    { type: "result", summary: "Nmap found 3 open ports.", data: { target: "example.com" } },
    { type: "error", message: "oops" },
  ] }));
  const modules = await discoverModules(root);
  const sarifExport = findModule(modules, "reporting/sarif-export");
  const outcome = await runModule(root, sarifExport, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.results, 2);
  assert.equal(result.data.sarif.version, "2.1.0");
  assert.equal(result.data.sarif.runs[0].results.length, 2);
  assert.equal(result.data.sarif.runs[0].results[0].message.text, "Nmap found 3 open ports.");
  const missing = await runModule(root, sarifExport, path.join(dir, "missing.json"));
  assert.equal(missing.status, "failed");
});

test("wrapper-hcxdumptool parses captured handshakes", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "hcxdumptool");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'starting capture on wlan0mon' 'PMKID captured: aa:bb:cc:dd:ee:ff' 'EAPOL M2 captured from 11:22:33:44:55:66'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "wireless/hcxdumptool"), "wlan0mon");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.captures.length, 2);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-wifite reports cracked networks", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "wifite");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '[+] Scanning for targets...' '[+] Cracked: TestWiFi (WPA2) - hunter2secret' '[+] Done'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "wireless/wifite"), "all");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.cracked.length, 1);
    assert.match(result.data.cracked[0], /TestWiFi/);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("discovery finds the v1.16.0 modules", async () => {
  const modules = await discoverModules(root);
  for (const id of ["automation/ansible-lint", "automation/vagrant", "exploitation/searchsploit", "exploitation/linpeas", "internal/smbclient", "internal/enum4linux", "wireless/hcxdumptool", "wireless/wifite"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
  }
  for (const id of ["reporting/html-report", "reporting/sarif-export"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "native");
  }
  assert.ok(modules.length >= 134, `expected at least 134 modules, got ${modules.length}`);
});

test("wrapper-rustscan parses open ports", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "rustscan");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'Open 192.168.1.10:22' 'Open 192.168.1.10:80' 'Open 192.168.1.10:443'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "network/rustscan"), "192.168.1.10");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.ports.length, 3);
    assert.equal(result.data.ports[1].port, 80);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-fping lists live hosts", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "fping");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '192.168.1.1' '192.168.1.10' '192.168.1.20'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "network/fping"), "192.168.1.0/24");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.hosts.length, 3);
    assert.equal(result.data.hosts[0], "192.168.1.1");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-hping3 reports TCP flags", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "hping3");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'len=46 ip=192.168.1.10 ttl=64 id=0 sport=80 flags=SA seq=0 win=29200 rtt=0.5 ms'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "network/hping3"), "192.168.1.10");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.flags, "SA");
    assert.equal(result.data.open, true);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-dnsx parses JSON records", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "dnsx");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '{\"host\": \"example.com\", \"a\": [\"93.184.216.34\"]}' '{\"host\": \"example.com\", \"aaaa\": [\"2606:2800:220:1:248:1893:25c8:1946\"]}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "recon/dnsx"), "example.com");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.records.length, 2);
    assert.deepEqual(result.data.records[0].a, ["93.184.216.34"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-katana lists crawled endpoints", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "katana");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'https://example.com/' 'https://example.com/login' 'https://example.com/api/users?id=1'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "recon/katana"), "https://example.com");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.endpoints.length, 3);
    assert.equal(result.data.endpoints[2], "https://example.com/api/users?id=1");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-gowitness reports screenshot files", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "gowitness");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'Screenshot written to screenshots/example.com.png' 'done'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "recon/gowitness"), "https://example.com");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.screenshots.length, 1);
    assert.match(result.data.screenshots[0], /example\.com\.png/);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-maigret parses found accounts", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "maigret");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '{\"GitHub\": {\"status\": \"found\", \"url\": \"https://github.com/hoshilily\"}, \"Twitter\": {\"status\": \"not_found\"}}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "osint/maigret"), "hoshilily");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.accounts.length, 1);
    assert.equal(result.data.accounts[0].site, "GitHub");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-holehe parses used-in lines", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "holehe");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '[+] Used in GitHub' '[+] Used in Twitter' '[-] Not used in Facebook'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "osint/holehe"), "hoshilily@wearehackerone.com");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.deepEqual(result.data.accounts, ["GitHub", "Twitter"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-arjun parses found parameters", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "arjun");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '[*] Probing the target...' 'Parameters found: id, q, page'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "web/arjun"), "https://example.com/search");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.deepEqual(result.data.parameters, ["id", "page", "q"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-paramspider parses parameter URLs", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "paramspider");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '[+] https://example.com/search?q=test' '[+] https://example.com/item?id=42'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "web/paramspider"), "example.com");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.urls.length, 2);
    assert.equal(result.data.urls[1], "https://example.com/item?id=42");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("discovery finds the v1.17.0 modules", async () => {
  const modules = await discoverModules(root);
  for (const id of ["network/rustscan", "network/fping", "network/hping3", "recon/dnsx", "recon/katana", "recon/gowitness", "osint/maigret", "osint/holehe", "web/arjun", "web/paramspider"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
  }
  assert.ok(modules.length >= 144, `expected at least 144 modules, got ${modules.length}`);
});

test("wrapper-tshark parses packet fields", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "tshark");
  await writeFile(fake, "#!/bin/sh\nprintf '1\\t192.168.1.10\\t8.8.8.8\\tDNS\\n2\\t192.168.1.10\\t93.184.216.34\\tTCP\\n'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "network/tshark"), "/tmp/capture.pcap");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.packets.length, 2);
    assert.equal(result.data.packets[0].protocol, "DNS");
    assert.equal(result.data.packets[1].dst, "93.184.216.34");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-spiderfoot parses JSON events", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "spiderfoot");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '{\"type\": \"IP_ADDRESS\", \"data\": \"93.184.216.34\"}' '{\"type\": \"DOMAIN_NAME\", \"data\": \"example.com\"}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "recon/spiderfoot"), "example.com");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.events.length, 2);
    assert.equal(result.data.events[0].type, "IP_ADDRESS");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-zap counts alert rows in the report", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "zap.sh");
  await writeFile(fake, "#!/bin/sh\nout=\"\"\nprev=\"\"\nfor a in \"$@\"; do if [ \"$prev\" = \"-quickout\" ]; then out=\"$a\"; fi; prev=\"$a\"; done\nprintf '%s\\n' '<html><body><table><tr><td>Cross Site Scripting</td></tr><tr><td>SQL Injection</td></tr></table></body></html>' > \"$out\"\necho \"ZAP scan complete\"\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "web/zap"), "https://example.com");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.alerts, 2);
    assert.match(result.data.report, /report\.html$/);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-testssl parses the JSON findings", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "testssl.sh");
  await writeFile(fake, "#!/bin/sh\nout=\"\"\nprev=\"\"\nfor a in \"$@\"; do if [ \"$prev\" = \"--jsonfile\" ]; then out=\"$a\"; fi; prev=\"$a\"; done\nprintf '%s' '{\"scanResult\": [{\"id\": \"heartbleed\", \"severity\": \"HIGH\", \"finding\": \"Vulnerable\"}, {\"id\": \"tls1_0\", \"severity\": \"OK\", \"finding\": \"not offered\"}, {\"id\": \"rc4\", \"severity\": \"MEDIUM\", \"finding\": \"offered\"}]}' > \"$out\"\necho \"testssl done\"\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "web/testssl"), "example.com:443");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.findings.length, 2);
    assert.equal(result.data.findings[0].id, "heartbleed");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-kiterunner parses API routes", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "kr");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'GET /api/v1/users' 'POST /api/v1/login' 'scanning...'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "api/kiterunner"), "https://example.com");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.routes.length, 2);
    assert.equal(result.data.routes[1].method, "POST");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("api/burp-import parses Burp XML issues", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "burp.xml");
  await writeFile(fixture, `<?xml version="1.0"?><issues><issue><name>Cross-site scripting (reflected)</name><severity>High</severity><host ip="93.184.216.34">example.com</host><path>/search</path></issue><issue><name>SQL injection</name><severity>Medium</severity><host ip="93.184.216.34">example.com</host><path>/item</path></issue></issues>`);
  const modules = await discoverModules(root);
  const burpImport = findModule(modules, "api/burp-import");
  const outcome = await runModule(root, burpImport, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.issues.length, 2);
  assert.equal(result.data.issues[0].name, "Cross-site scripting (reflected)");
  assert.equal(result.data.issues[1].severity, "Medium");
  const missing = await runModule(root, burpImport, path.join(dir, "missing.xml"));
  assert.equal(missing.status, "failed");
});

test("wrapper-aapt parses APK badging", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "aapt");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' \"package: name='com.example.app' versionCode='12' versionName='1.2.0'\" \"application-label:'Example'\" \"uses-permission: name='android.permission.INTERNET'\" \"uses-permission: name='android.permission.ACCESS_FINE_LOCATION'\"\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "mobile/aapt"), "/tmp/app.apk");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.package, "com.example.app");
    assert.equal(result.data.version_name, "1.2.0");
    assert.equal(result.data.permissions.length, 2);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-frida lists device processes", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "frida-ps");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '  PID  Name' ' 1234  com.example.app' ' 5678  system_server'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "mobile/frida"), "usb");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.processes.length, 2);
    assert.equal(result.data.processes[0].pid, 1234);
    assert.equal(result.data.processes[1].name, "system_server");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-bettercap parses net.show hosts", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "bettercap");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '192.168.1.1  aa:bb:cc:dd:ee:ff  Router' '192.168.1.10  11:22:33:44:55:66  Laptop'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "wireless/bettercap"), "wlan0");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.hosts.length, 2);
    assert.equal(result.data.hosts[0].ip, "192.168.1.1");
    assert.equal(result.data.hosts[1].mac, "11:22:33:44:55:66");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-kismet reads devices from the kismetdb JSON", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "kismetdb");
  await writeFile(fake, "#!/bin/sh\nout=\"\"\nprev=\"\"\nfor a in \"$@\"; do if [ \"$prev\" = \"--out\" ]; then out=\"$a\"; fi; prev=\"$a\"; done\nprintf '%s' '[{\"mac\": \"aa:bb:cc:dd:ee:ff\", \"ssid\": \"HomeWiFi\"}, {\"mac\": \"11:22:33:44:55:66\", \"ssid\": \"CafeNet\"}]' > \"$out\"\necho \"done\"\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "wireless/kismet"), "/tmp/capture.kismet");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.devices.length, 2);
    assert.equal(result.data.devices[0].ssid, "HomeWiFi");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-cupp builds a wordlist from profile answers", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "cupp");
  await writeFile(fake, "#!/bin/sh\ncat > /dev/null\nprintf '%s\\n' 'Saving dictionary to /tmp/john.txt' '1234 words generated'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "password/cupp"), "john", { name: "John", surname: "Doe", birthdate: "01011990" });
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.wordlist, "/tmp/john.txt");
    assert.equal(result.data.count, 1234);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-impacket parses AS-REP hashes", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "GetNPUsers.py");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '$krb5asrep$23$guest@WORKGROUP:abcdef0123456789' 'done'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "internal/impacket"), "192.168.1.5");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.hashes.length, 1);
    assert.match(result.data.hashes[0], /krb5asrep/);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-ldapdomaindump reads domain users", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "ldapdomaindump");
  await writeFile(fake, "#!/bin/sh\nout=\"\"\nprev=\"\"\nfor a in \"$@\"; do if [ \"$prev\" = \"-o\" ]; then out=\"$a\"; fi; prev=\"$a\"; done\nprintf '%s' '[{\"username\": \"alice\"}, {\"username\": \"bob\"}]' > \"$out/domain_users.json\"\necho \"done\"\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "internal/ldapdomaindump"), "192.168.1.5", { domain: "CORP", user: "reader", password: "secret" });
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.deepEqual(result.data.users, ["alice", "bob"]);
    assert.equal(result.data.password, undefined);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-bulk-extractor carves emails and URLs", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "bulk_extractor");
  await writeFile(fake, "#!/bin/sh\nout=\"\"\nprev=\"\"\nfor a in \"$@\"; do if [ \"$prev\" = \"-o\" ]; then out=\"$a\"; fi; prev=\"$a\"; done\nprintf '%s\\n' '# bulk_extractor email' '1234 alice@example.com' '5678 bob@example.com' > \"$out/email.txt\"\nprintf '%s\\n' '# bulk_extractor url' '1234 https://example.com/login' > \"$out/url.txt\"\necho \"done\"\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "forensics/bulk-extractor"), "/tmp/disk.img");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.deepEqual(result.data.emails, ["alice@example.com", "bob@example.com"]);
    assert.deepEqual(result.data.urls, ["https://example.com/login"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("discovery finds the v1.18.0 modules", async () => {
  const modules = await discoverModules(root);
  for (const id of ["network/tshark", "recon/spiderfoot", "web/zap", "web/testssl", "api/kiterunner", "mobile/aapt", "mobile/frida", "wireless/bettercap", "wireless/kismet", "password/cupp", "internal/impacket", "internal/ldapdomaindump", "forensics/bulk-extractor"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
  }
  const burpImport = findModule(modules, "api/burp-import");
  assert.ok(burpImport);
  assert.equal(burpImport.manifest.kind, "native");
  assert.ok(modules.length >= 158, `expected at least 158 modules, got ${modules.length}`);
});

test("wrapper-recon-ng lists matching modules", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "recon-ng");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'recon/domains-hosts/google_site_web' 'recon/domains-hosts/brute_hosts' 'some other line'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "osint/recon-ng"), "domains-hosts");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.modules.length, 2);
    assert.equal(result.data.modules[0], "recon/domains-hosts/google_site_web");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("mobile/mobsf-import reads a MobSF JSON report", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "mobsf.json");
  await writeFile(fixture, JSON.stringify({ app_name: "Example", package_name: "com.example.app", average_cvss: 7.5, security_score: 45, findings: { a: 1, b: 2 } }));
  const modules = await discoverModules(root);
  const mobsfImport = findModule(modules, "mobile/mobsf-import");
  const outcome = await runModule(root, mobsfImport, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.app_name, "Example");
  assert.equal(result.data.average_cvss, 7.5);
  assert.equal(result.data.findings, 2);
  const missing = await runModule(root, mobsfImport, path.join(dir, "missing.json"));
  assert.equal(missing.status, "failed");
});

test("internal/bloodhound-import reads a BloodHound export", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "users.json");
  await writeFile(fixture, JSON.stringify({ meta: { type: "users", count: 2 }, data: [{ properties: { name: "alice@corp.local" } }, { properties: { name: "bob@corp.local" } }] }));
  const modules = await discoverModules(root);
  const bloodhoundImport = findModule(modules, "internal/bloodhound-import");
  const outcome = await runModule(root, bloodhoundImport, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.type, "users");
  assert.equal(result.data.total, 2);
  assert.deepEqual(result.data.names, ["alice@corp.local", "bob@corp.local"]);
  const missing = await runModule(root, bloodhoundImport, path.join(dir, "missing.json"));
  assert.equal(missing.status, "failed");
});

test("wrapper-scoutsuite reads findings from the results file", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "scout");
  await writeFile(fake, "#!/bin/sh\nout=\"\"\nprev=\"\"\nfor a in \"$@\"; do if [ \"$prev\" = \"--report-dir\" ]; then out=\"$a\"; fi; prev=\"$a\"; done\nmkdir -p \"$out/scoutsuite-report/scoutsuite-results\"\nprintf '%s' 'scoutsuite_results = {\"service_list\": [\"ec2\", \"s3\"], \"services\": {\"ec2\": {\"findings\": {\"EC2-001\": {\"items\": [\"i-123\"], \"level\": \"danger\"}, \"EC2-002\": {\"items\": [], \"level\": \"warning\"}}}, \"s3\": {\"findings\": {\"S3-001\": {\"items\": [\"bucket1\"], \"level\": \"danger\"}}}}}' > \"$out/scoutsuite-report/scoutsuite-results/scoutsuite_results_aws-default.js\"\necho \"ScoutSuite done\"\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "cloud/scoutsuite"), "aws");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.services, 2);
    assert.equal(result.data.findings, 3);
    assert.equal(result.data.danger, 2);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-cloudsploit parses JSON check lines", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "cloudsploit");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '{\"plugin\": \"ec2Encryption\", \"resource\": \"i-123\", \"region\": \"us-east-1\", \"result\": \"FAIL\"}' '{\"plugin\": \"s3Encryption\", \"resource\": \"bucket1\", \"region\": \"us-east-1\", \"result\": \"PASS\"}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "cloud/cloudsploit"), "/tmp/config.js");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.total, 2);
    assert.equal(result.data.failures, 1);
    assert.equal(result.data.results[0].plugin, "ec2Encryption");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-kube-hunter parses the JSON report", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "kube-hunter");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '{\"nodes\": [{\"type\": \"Node/Master\", \"location\": \"10.0.0.1\"}], \"vulnerabilities\": [{\"vulnerability\": \"K8s API Server\", \"severity\": \"high\"}, {\"vulnerability\": \"Exposed Dashboard\", \"severity\": \"medium\"}]}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "cloud/kube-hunter"), "10.0.0.1");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.vulnerabilities.length, 2);
    assert.equal(result.data.vulnerabilities[0].severity, "high");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-grype parses vulnerability matches", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "grype");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '{\"matches\": [{\"vulnerability\": {\"id\": \"CVE-2021-44228\", \"severity\": \"Critical\"}, \"artifact\": {\"name\": \"log4j-core\", \"version\": \"2.14.0\"}}, {\"vulnerability\": {\"id\": \"CVE-2022-1234\", \"severity\": \"High\"}, \"artifact\": {\"name\": \"openssl\", \"version\": \"1.1.1\"}}]}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "devsecops/grype"), "alpine:3.14");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.vulnerabilities.length, 2);
    assert.equal(result.data.vulnerabilities[0].id, "CVE-2021-44228");
    assert.equal(result.data.vulnerabilities[1].package, "openssl");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-syft parses the package inventory", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "syft");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '{\"artifacts\": [{\"name\": \"openssl\", \"version\": \"1.1.1\", \"type\": \"deb\"}, {\"name\": \"curl\", \"version\": \"7.80.0\", \"type\": \"deb\"}]}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "devsecops/syft"), "alpine:3.14");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.packages.length, 2);
    assert.equal(result.data.packages[0].name, "openssl");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-tfsec parses the JSON findings", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "tfsec");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '{\"results\": [{\"rule_id\": \"aws-s3-enable-versioning\", \"severity\": \"WARNING\", \"description\": \"S3 bucket has versioning disabled\", \"resource\": \"aws_s3_bucket.main\"}]}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "devsecops/tfsec"), "/tmp/terraform");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.findings.length, 1);
    assert.equal(result.data.findings[0].rule, "aws-s3-enable-versioning");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-trufflehog reports detectors without raw secrets", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "trufflehog");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' '{\"DetectorName\": \"AWS\", \"Verified\": true, \"Raw\": \"AKIAIOSFODNN7EXAMPLE\", \"SourceMetadata\": {\"Data\": {\"Filesystem\": {\"file\": \"config.env\"}}}}' '{\"DetectorName\": \"GitHub\", \"Verified\": false, \"Raw\": \"ghp_fakekey1234567890\", \"SourceMetadata\": {\"Data\": {\"Filesystem\": {\"file\": \"token.txt\"}}}}'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "devsecops/trufflehog"), "/tmp/repo");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.secrets.length, 2);
    assert.equal(result.data.secrets[0].detector, "AWS");
    assert.equal(result.data.secrets[0].verified, true);
    assert.equal(result.data.secrets[0].file, "config.env");
    assert.equal(result.data.secrets[0].Raw, undefined);
    assert.equal(JSON.stringify(results).includes("AKIAIOSFODNN7EXAMPLE"), false);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("code-audit/codeql-import parses a SARIF file", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "codeql.sarif");
  await writeFile(fixture, JSON.stringify({ version: "2.1.0", runs: [{ tool: { driver: { name: "CodeQL" } }, results: [
    { ruleId: "js/sql-injection", level: "error", message: { text: "SQL injection" } },
    { ruleId: "js/xss", level: "warning", message: { text: "Cross-site scripting" } },
  ] }] }));
  const modules = await discoverModules(root);
  const codeqlImport = findModule(modules, "code-audit/codeql-import");
  const outcome = await runModule(root, codeqlImport, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.issues.length, 2);
  assert.equal(result.data.issues[0].rule, "js/sql-injection");
  assert.equal(result.data.issues[1].level, "warning");
  const missing = await runModule(root, codeqlImport, path.join(dir, "missing.sarif"));
  assert.equal(missing.status, "failed");
});

test("wrapper-eslint parses JSON lint issues", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "eslint");
  await writeFile(fake, "#!/bin/sh\nprintf '%s' '[{\"filePath\": \"/tmp/app.js\", \"messages\": [{\"ruleId\": \"no-eval\", \"severity\": 2, \"message\": \"eval can be harmful\", \"line\": 42}, {\"ruleId\": \"no-unused-vars\", \"severity\": 1, \"message\": \"x is defined but never used\", \"line\": 7}]}]'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "code-audit/eslint"), "/tmp/app.js");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.issues.length, 2);
    assert.equal(result.data.issues[0].rule, "no-eval");
    assert.equal(result.data.issues[0].line, 42);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-ripgrep parses file line matches", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "rg");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'src/app.js:42:// TODO: fix this later' 'src/db.js:10:// TODO: add index'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "code-audit/ripgrep"), "/tmp/repo", { pattern: "TODO" });
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.matches.length, 2);
    assert.equal(result.data.matches[0].file, "src/app.js");
    assert.equal(result.data.matches[0].line, 42);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("forensics/autopsy-import counts artifacts by section", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "autopsy.html");
  await writeFile(fixture, "<html><body><h2>Web History</h2><table><tr><td>example.com</td></tr><tr><td>test.com</td></tr></table><h2>File System</h2><table><tr><td>file1.txt</td></tr></table></body></html>");
  const modules = await discoverModules(root);
  const autopsyImport = findModule(modules, "forensics/autopsy-import");
  const outcome = await runModule(root, autopsyImport, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.total, 3);
  assert.equal(result.data.sections.length, 2);
  assert.equal(result.data.sections[0].name, "Web History");
  assert.equal(result.data.sections[0].artifacts, 2);
  const missing = await runModule(root, autopsyImport, path.join(dir, "missing.html"));
  assert.equal(missing.status, "failed");
});

test("discovery finds the v1.19.0 modules", async () => {
  const modules = await discoverModules(root);
  for (const id of ["osint/recon-ng", "cloud/scoutsuite", "cloud/cloudsploit", "cloud/kube-hunter", "devsecops/grype", "devsecops/syft", "devsecops/tfsec", "devsecops/trufflehog", "code-audit/eslint", "code-audit/ripgrep"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
  }
  for (const id of ["mobile/mobsf-import", "internal/bloodhound-import", "code-audit/codeql-import", "forensics/autopsy-import"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "native");
  }
  assert.ok(modules.length >= 172, `expected at least 172 modules, got ${modules.length}`);
});

test("wrapper-foremost counts carved files by type", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "foremost");
  await writeFile(fake, "#!/bin/sh\nout=\"\"\nprev=\"\"\nfor a in \"$@\"; do if [ \"$prev\" = \"-o\" ]; then out=\"$a\"; fi; prev=\"$a\"; done\nmkdir -p \"$out/jpg\" \"$out/zip\"\nprintf 'x' > \"$out/jpg/00000001.jpg\"\nprintf 'x' > \"$out/jpg/00000002.jpg\"\nprintf 'x' > \"$out/zip/00000003.zip\"\necho \"done\"\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "forensics/foremost"), "/tmp/disk.img");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.total, 3);
    assert.equal(result.data.carved.jpg, 2);
    assert.equal(result.data.carved.zip, 1);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-sigma converts a rule to a query", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "sigma");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'index=main sourcetype=WinEventLog EventCode=4688 CommandLine=\"*powershell*\"'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "incident-response/sigma"), "/tmp/rule.yml");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.backend, "splunk");
    assert.match(result.data.query, /powershell/);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-hayabusa parses the timeline CSV", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "hayabusa");
  await writeFile(fake, "#!/bin/sh\nout=\"\"\nprev=\"\"\nfor a in \"$@\"; do if [ \"$prev\" = \"-o\" ]; then out=\"$a\"; fi; prev=\"$a\"; done\nprintf '%s\\n' 'Datetime,Computer,Level,RuleTitle,Details' '2026-12-03 07:00:00,PC01,high,Suspicious PowerShell,powershell -enc' '2026-12-03 07:01:00,PC01,medium,Logon Failure,4625' > \"$out\"\necho \"done\"\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "incident-response/hayabusa"), "/tmp/logs");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.events, 2);
    assert.equal(result.data.by_level.high, 1);
    assert.equal(result.data.by_level.medium, 1);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-chainsaw parses hunt detections", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "chainsaw");
  await writeFile(fake, "#!/bin/sh\nout=\"\"\nprev=\"\"\nfor a in \"$@\"; do if [ \"$prev\" = \"--output\" ]; then out=\"$a\"; fi; prev=\"$a\"; done\nmkdir -p \"$out\"\nprintf '%s' '[{\"name\": \"Mimikatz Detection\", \"level\": \"high\"}, {\"name\": \"Suspicious Logon\", \"level\": \"medium\"}]' > \"$out/hunt.json\"\necho \"done\"\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "incident-response/chainsaw"), "/tmp/logs");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.detections.length, 2);
    assert.equal(result.data.detections[0].name, "Mimikatz Detection");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("incident-response/velociraptor-import reads a JSON export", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "velociraptor.json");
  await writeFile(fixture, JSON.stringify([{ ClientId: "C.123", Hostname: "PC01" }, { ClientId: "C.456", Hostname: "PC02" }]));
  const modules = await discoverModules(root);
  const velociraptorImport = findModule(modules, "incident-response/velociraptor-import");
  const outcome = await runModule(root, velociraptorImport, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.format, "json");
  assert.equal(result.data.rows, 2);
  assert.deepEqual(result.data.columns, ["ClientId", "Hostname"]);
  const missing = await runModule(root, velociraptorImport, path.join(dir, "missing.json"));
  assert.equal(missing.status, "failed");
});

test("vuln-management/qualys-import parses a Qualys XML report", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "qualys.xml");
  await writeFile(fixture, "<ASSET_DATA_REPORT><HOST_LIST><HOST><IP>192.168.1.10</IP><VULN_INFO_LIST><VULN_INFO><QID>12345</QID><SEVERITY>4</SEVERITY></VULN_INFO><VULN_INFO><QID>67890</QID><SEVERITY>3</SEVERITY></VULN_INFO></VULN_INFO_LIST></HOST></HOST_LIST></ASSET_DATA_REPORT>");
  const modules = await discoverModules(root);
  const qualysImport = findModule(modules, "vuln-management/qualys-import");
  const outcome = await runModule(root, qualysImport, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.deepEqual(result.data.hosts, ["192.168.1.10"]);
  assert.equal(result.data.vulnerabilities.length, 2);
  assert.equal(result.data.vulnerabilities[0].qid, "12345");
  assert.equal(result.data.vulnerabilities[0].severity, "4");
  const missing = await runModule(root, qualysImport, path.join(dir, "missing.xml"));
  assert.equal(missing.status, "failed");
});

test("wrapper-openscap counts pass and fail results", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "oscap");
  await writeFile(fake, "#!/bin/sh\nout=\"\"\nprev=\"\"\nfor a in \"$@\"; do if [ \"$prev\" = \"--results\" ]; then out=\"$a\"; fi; prev=\"$a\"; done\nprintf '%s' '<Benchmark><TestResult><rule-result idref=\"xccdf_rule_1\" result=\"pass\"/><rule-result idref=\"xccdf_rule_2\" result=\"fail\"/><rule-result idref=\"xccdf_rule_3\" result=\"pass\"/></TestResult></Benchmark>' > \"$out\"\necho \"done\"\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "blue-team/openscap"), "/tmp/ssg-ds.xml");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.pass, 2);
    assert.equal(result.data.fail, 1);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-auditd parses ausearch records", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "ausearch");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'type=SYSCALL msg=audit(1770000000.000:1): arch=c000003e syscall=59' '----' 'type=EXECVE msg=audit(1770000000.000:2): argc=2' '----'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "blue-team/auditd"), "priv-esc");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.records, 2);
    assert.deepEqual(result.data.types, ["EXECVE", "SYSCALL"]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("reporting/docx-export builds a valid DOCX file", async () => {
  const { writeFile } = await import("node:fs/promises");
  const { inflateRawSync } = await import("node:zlib");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "results.json");
  await writeFile(fixture, JSON.stringify({ module: { id: "network/nmap" }, events: [
    { type: "result", summary: "Nmap found 3 open ports.", data: { target: "example.com" } },
    { type: "error", message: "oops" },
  ] }));
  const modules = await discoverModules(root);
  const docxExport = findModule(modules, "reporting/docx-export");
  const outcome = await runModule(root, docxExport, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.events, 2);
  assert.ok(result.data.docx.startsWith("UEsDB"));
  const bytes = Buffer.from(result.data.docx, "base64");
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const nameIndex = bytes.indexOf(Buffer.from("word/document.xml"));
  assert.ok(nameIndex > 0);
  const localHeaderStart = nameIndex - 30;
  const compressedSize = bytes.readUInt32LE(localHeaderStart + 18);
  const dataStart = nameIndex + "word/document.xml".length;
  const documentXml = inflateRawSync(bytes.subarray(dataStart, dataStart + compressedSize)).toString("utf8");
  assert.match(documentXml, /Nmap found 3 open ports\./);
  const missing = await runModule(root, docxExport, path.join(dir, "missing.json"));
  assert.equal(missing.status, "failed");
});

test("reporting/pdf-export builds a valid PDF file", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fixture-"));
  const fixture = path.join(dir, "results.json");
  await writeFile(fixture, JSON.stringify({ module: { id: "network/nmap" }, events: [
    { type: "result", summary: "Nmap found 3 open ports.", data: { target: "example.com" } },
    { type: "error", message: "oops" },
  ] }));
  const modules = await discoverModules(root);
  const pdfExport = findModule(modules, "reporting/pdf-export");
  const outcome = await runModule(root, pdfExport, fixture);
  assert.equal(outcome.status, "completed");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  const result = results.events.find((event) => event.type === "result");
  assert.equal(result.data.events, 2);
  assert.ok(result.data.pdf.startsWith("JVBERi"));
  const text = Buffer.from(result.data.pdf, "base64").toString("utf8");
  assert.match(text, /^%PDF-1\.4/);
  assert.match(text, /Nmap found 3 open ports\./);
  assert.match(text, /%%EOF$/);
  const missing = await runModule(root, pdfExport, path.join(dir, "missing.json"));
  assert.equal(missing.status, "failed");
});

test("wrapper-beef reports the installed version", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "beef");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'BeEF version 0.5.4.0'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "exploitation/beef"), "localhost");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.version, "0.5.4.0");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-sliver reports the installed version", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "sliver-server");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'v1.5.42'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "exploitation/sliver"), "localhost");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.version, "1.5.42");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-covenant reports the installed version", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "Covenant");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'Covenant 0.7'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "exploitation/covenant"), "localhost");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.version, "0.7");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("wrapper-mythic reports service status", async () => {
  const { writeFile, chmod, mkdir } = await import("node:fs/promises");
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  const binDir = path.join(dir, "bin");
  await mkdir(binDir);
  const fake = path.join(binDir, "mythic");
  await writeFile(fake, "#!/bin/sh\nprintf '%s\\n' 'mythic_server: running' 'mythic_postgres: running' 'mythic_redis: stopped'\n");
  await chmod(fake, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${binDir}:${oldPath}`;
  try {
    const modules = await discoverModules(root);
    const outcome = await runModule(root, findModule(modules, "exploitation/mythic"), "localhost");
    assert.equal(outcome.status, "completed");
    const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
    const result = results.events.find((event) => event.type === "result");
    assert.equal(result.data.services.length, 3);
    assert.equal(result.data.services[0].status, "running");
    assert.equal(result.data.services[2].status, "stopped");
  } finally {
    process.env.PATH = oldPath;
  }
});

test("discovery finds the v1.20.0 modules", async () => {
  const modules = await discoverModules(root);
  for (const id of ["forensics/foremost", "incident-response/sigma", "incident-response/hayabusa", "incident-response/chainsaw", "blue-team/openscap", "blue-team/auditd", "exploitation/beef", "exploitation/sliver", "exploitation/covenant", "exploitation/mythic"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "wrapper");
  }
  for (const id of ["incident-response/velociraptor-import", "vuln-management/qualys-import", "reporting/docx-export", "reporting/pdf-export"]) {
    const found = findModule(modules, id);
    assert.ok(found, id);
    assert.equal(found.manifest.kind, "native");
  }
  assert.ok(modules.length >= 186, `expected at least 186 modules, got ${modules.length}`);
});

test("banner picks the largest variant that fits the terminal", () => {
  assert.equal(selectBanner(120), BANNER);
  assert.equal(selectBanner(80), BANNER);
  assert.equal(selectBanner(74), COMPACT_BANNER);
  assert.equal(selectBanner(40), PLAIN_BANNER);
  assert.equal(selectGoodbyeBanner(100), GOODBYE_BANNER);
  assert.equal(selectGoodbyeBanner(40), GOODBYE_COMPACT_BANNER);
  assert.equal(selectGoodbyeBanner(20), "GoodBye!");
});

test("banner staggers Framework so its F sits under the T of Cantarella", () => {
  const lines = BANNER.split("\n");
  assert.equal(lines.length, 10);
  assert.ok(lines[1].includes("| |_"));
  assert.equal(lines[1].indexOf("|", 8), lines[6].indexOf("|"));
  assert.equal(lines[0].indexOf("_", 8), lines[5].indexOf("_____"));
  const compact = COMPACT_BANNER.split("\n");
  assert.equal(compact[1].indexOf("|", 8), compact[5].indexOf("|"));
});

test("centerLines pads the whole block uniformly", () => {
  assert.deepEqual(centerLines(["ab", "abcd"], 10), ["   ab", "   abcd"]);
  assert.deepEqual(centerLines(["ab", "abcd"], 3), ["ab", "abcd"]);
});

test("main header renders banner, dividers and info in order", () => {
  const header = renderMainHeader({
    version: "1.22.0",
    modules: { total: 186, wrappers: 127, native: 59 },
    tools: { ready: 127, total: 127 },
    update: "up-to-date",
    columns: 100,
    color: true,
  });
  const plain = header.replace(/\x1b\[[0-9;]*m/g, "");
  assert.ok(plain.indexOf("____") < plain.indexOf("Version: 1.22.0"));
  assert.ok(plain.indexOf("Version: 1.22.0") < plain.indexOf("Author: 21xthSerenade"));
  assert.ok(plain.indexOf("Author: 21xthSerenade") < plain.indexOf("Modules: 186 (127 wrappers, 59 native)"));
  assert.ok(plain.indexOf("Modules:") < plain.indexOf("External tools: 127/127 ready"));
  assert.ok(plain.indexOf("External tools:") < plain.indexOf("Update: Up to date"));
  const dividers = plain.split("\n").filter((line) => /^-+$/.test(line));
  assert.ok(dividers.length >= 2);
  assert.ok(header.includes("\x1b[38;2;57;197;187m"));
  assert.ok(!header.includes("\x1b[32m"));
  const plainHeader = renderMainHeader({
    version: "1.22.0",
    modules: { total: 186, wrappers: 127, native: 59 },
    tools: null,
    update: "need-updates",
    columns: 60,
    color: false,
  });
  assert.ok(!plainHeader.includes("\x1b["));
  assert.ok(plainHeader.includes("External tools: not checked yet (run canta doctor)"));
  assert.ok(plainHeader.includes("Update: Need Updates"));
  const unknownHeader = renderMainHeader({
    version: "1.22.0",
    modules: { total: 186, wrappers: 127, native: 59 },
    tools: null,
    update: "unknown",
    columns: 60,
    color: false,
  });
  assert.ok(unknownHeader.includes("Update: Unknown"));
});

test("main menu lists all 22 categories, then Help, Update, Settings, GUI, Install tools, Exit", () => {
  assert.equal(CATEGORIES.length, 22);
  const items = buildMainMenuItems(CATEGORIES);
  assert.equal(items.length, 28);
  assert.deepEqual(
    items.map((item) => item.label),
    [...CATEGORIES.map((category) => category.name), "Help", "Update", "Settings", "GUI", "Install tools", "Exit"],
  );
});

test("menu layout picks two columns only when wide and tall enough", () => {
  const items = buildMainMenuItems(CATEGORIES);
  const headerLines = 21;
  const wide = computeMenuLayout({ columns: 140, rows: 45, headerLines, items });
  assert.equal(wide.mode, "two-column");
  assert.equal(wide.columns, 2);
  assert.equal(wide.menuRows, 14);
  const narrow = computeMenuLayout({ columns: 120, rows: 45, headerLines, items });
  assert.equal(narrow.mode, "scroll");
  const short = computeMenuLayout({ columns: 140, rows: 30, headerLines, items });
  assert.equal(short.mode, "scroll");
  const termux = computeMenuLayout({ columns: 80, rows: 24, headerLines, items });
  assert.equal(termux.mode, "scroll");
  const small = computeMenuLayout({
    columns: 80,
    rows: 24,
    headerLines: 5,
    items: [{ label: "One" }, { label: "Two" }, { label: "Three" }, { label: "Four" }],
  });
  assert.equal(small.mode, "two-column");
  assert.equal(small.menuRows, 2);
  assert.ok(menuColumnWidth(items) > 60);
});

test("grid navigation moves within columns and across them", () => {
  assert.equal(gridMove(0, "down", 28), 1);
  assert.equal(gridMove(13, "down", 28), 0);
  assert.equal(gridMove(0, "up", 28), 13);
  assert.equal(gridMove(14, "up", 28), 27);
  assert.equal(gridMove(0, "right", 28), 14);
  assert.equal(gridMove(14, "left", 28), 0);
  assert.equal(gridMove(27, "right", 28), 13);
  assert.equal(gridMove(7, "right", 28), 21);
  assert.equal(gridMove(21, "left", 28), 7);
  assert.equal(gridMove(0, "left", 28), 14);
  assert.equal(gridMove(13, "right", 28), 27);
  assert.equal(gridMove(27, "down", 28), 14);
});

test("menu window shows a slice with more above and below indicators", () => {
  assert.deepEqual(computeMenuWindow(5, 0, 10), {
    start: 0,
    end: 5,
    hasAbove: false,
    hasBelow: false,
  });
  assert.deepEqual(computeMenuWindow(28, 0, 10), {
    start: 0,
    end: 9,
    hasAbove: false,
    hasBelow: true,
  });
  assert.deepEqual(computeMenuWindow(28, 27, 10), {
    start: 19,
    end: 28,
    hasAbove: true,
    hasBelow: false,
  });
  const middle = computeMenuWindow(28, 13, 10);
  assert.equal(middle.hasAbove, true);
  assert.equal(middle.hasBelow, true);
  assert.ok(middle.start <= 13 && 13 < middle.end);
});

test("submenu items end with Back and never Exit", () => {
  const items = buildSubmenuItems([
    { manifest: { id: "web/nikto", risk: "medium" } },
    { manifest: { id: "web/wpscan", risk: "medium" } },
  ]);
  assert.deepEqual(items.map((item) => item.label), ["web/nikto", "web/wpscan", "Back"]);
  assert.ok(!items.some((item) => item.label === "Exit"));
  assert.equal(items[0].hint, "medium");
});

test("help screen shows keybindings without double hyphens", () => {
  const help = helpScreen("1.23.0");
  assert.ok(help.includes("Up / Down arrows"));
  assert.ok(help.includes("Esc"));
  assert.ok(help.includes("canta modules list"));
  assert.ok(help.includes("canta install"));
  assert.ok(help.includes("canta update tools"));
  const keysSection = help.split("Usage:")[0];
  assert.ok(!keysSection.includes("--"));
  assert.ok(!help.includes("—"));
});

test("ui cache fingerprints the module set and refreshes on change", async () => {
  const oldHome = process.env.CANTA_HOME;
  process.env.CANTA_HOME = await mkdtemp(path.join(os.tmpdir(), "cantarella-cache-"));
  try {
    const modsA = [
      { manifest: { id: "lab/hello", kind: "native" } },
      { manifest: { id: "web/nikto", kind: "wrapper" } },
    ];
    const modsB = [...modsA, { manifest: { id: "web/wpscan", kind: "wrapper" } }];
    assert.notEqual(fingerprintModules(modsA), fingerprintModules(modsB));
    assert.equal(await readUiCache(root), null);
    const first = await refreshUiCache(root, "1.22.0", modsA);
    assert.equal(first.modules.total, 2);
    assert.equal(first.modules.wrappers, 1);
    assert.equal(first.modules.native, 1);
    assert.equal(first.tools, null);
    assert.equal(first.update.status, "unknown");
    const rawBefore = await readFile(cachePath(root), "utf8");
    const second = await refreshUiCache(root, "1.22.0", modsA);
    assert.equal(await readFile(cachePath(root), "utf8"), rawBefore);
    assert.equal(second.fingerprint, first.fingerprint);
    const third = await refreshUiCache(root, "1.22.0", modsB);
    assert.equal(third.modules.total, 3);
    assert.notEqual(third.fingerprint, first.fingerprint);
    assert.equal(await clearUiCache(root), true);
    assert.equal(await readUiCache(root), null);
  } finally {
    if (oldHome === undefined) delete process.env.CANTA_HOME;
    else process.env.CANTA_HOME = oldHome;
  }
});

test("background update check refreshes the cached status without blocking", async () => {
  const http = await import("node:http");
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ version: "9.9.9" }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const oldHome = process.env.CANTA_HOME;
  const oldRegistry = process.env.CANTA_REGISTRY_URL;
  process.env.CANTA_HOME = await mkdtemp(path.join(os.tmpdir(), "cantarella-update-"));
  process.env.CANTA_REGISTRY_URL = `http://127.0.0.1:${port}/cantarella-framework/latest`;
  try {
    const mods = [{ manifest: { id: "lab/hello", kind: "native" } }];
    await refreshUiCache(root, "1.22.0", mods);
    kickOffBackgroundUpdateCheck(root, "1.22.0", mods);
    let status = "unknown";
    for (let i = 0; i < 30; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      const cache = await readUiCache(root);
      if (cache && cache.update.status !== "unknown") {
        status = cache.update.status;
        break;
      }
    }
    assert.equal(status, "need-updates");
  } finally {
    server.close();
    if (oldHome === undefined) delete process.env.CANTA_HOME;
    else process.env.CANTA_HOME = oldHome;
    if (oldRegistry === undefined) delete process.env.CANTA_REGISTRY_URL;
    else process.env.CANTA_REGISTRY_URL = oldRegistry;
  }
});

test("background update check shows Unknown when the registry is unreachable", async () => {
  const oldHome = process.env.CANTA_HOME;
  const oldRegistry = process.env.CANTA_REGISTRY_URL;
  process.env.CANTA_HOME = await mkdtemp(path.join(os.tmpdir(), "cantarella-offline-"));
  process.env.CANTA_REGISTRY_URL = "http://127.0.0.1:1/cantarella-framework/latest";
  try {
    const mods = [{ manifest: { id: "lab/hello", kind: "native" } }];
    await refreshUiCache(root, "1.22.0", mods);
    kickOffBackgroundUpdateCheck(root, "1.22.0", mods);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const cache = await readUiCache(root);
    assert.ok(cache);
    assert.equal(cache.update.status, "unknown");
    assert.ok(cache.update.checked_at);
  } finally {
    if (oldHome === undefined) delete process.env.CANTA_HOME;
    else process.env.CANTA_HOME = oldHome;
    if (oldRegistry === undefined) delete process.env.CANTA_REGISTRY_URL;
    else process.env.CANTA_REGISTRY_URL = oldRegistry;
  }
});

test("goodbye screen centers the GoodBye art", () => {
  const screen = goodbyeScreen(100, 30, false);
  const lines = screen.split("\n");
  assert.equal(lines[0], "");
  assert.ok(screen.includes("Thanks for using Cantarella Framework."));
  assert.ok(screen.includes("|___/"));
  const artLine = lines.find((line) => line.includes("____"));
  assert.ok(artLine.startsWith(" "));
  const colored = goodbyeScreen(100, 30, true);
  assert.ok(colored.includes("\x1b[38;2;57;197;187m"));
  assert.ok(!colored.includes("\x1b[32m"));
});

test("first run creates the runtime workspace without an install script", async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), "cantarella-firstrun-"));
  const oldHome = process.env.CANTA_HOME;
  process.env.CANTA_HOME = home;
  try {
    assert.equal(checkNodeVersion(), null);
    await ensureFirstRun(root);
    await stat(path.join(home, "cache"));
    await stat(path.join(home, "runs"));
    await ensureFirstRun(root);
    await stat(path.join(home, "cache"));
  } finally {
    if (oldHome === undefined) delete process.env.CANTA_HOME;
    else process.env.CANTA_HOME = oldHome;
  }
  const { execFile } = await import("node:child_process");
  const out = await new Promise((resolve, reject) => {
    execFile(
      "node",
      [path.join(root, "packages/cli/dist/cli.js"), "--version"],
      { env: { ...process.env, CANTA_HOME: home } },
      (error, stdout) => {
        if (error) reject(error);
        else resolve(stdout);
      },
    );
  });
  assert.equal(out.trim(), "1.23.3");
  await stat(path.join(home, "cache"));
  await stat(path.join(home, "runs"));
  const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  assert.equal(pkg.scripts.postinstall, undefined);
  assert.ok(!pkg.files.includes("scripts/postinstall.mjs"));
});

test("cli reports version 1.23.3", async () => {
  const { execFile } = await import("node:child_process");
  const out = await new Promise((resolve, reject) => {
    execFile("node", [path.join(root, "packages/cli/dist/cli.js"), "--version"], (error, stdout) => {
      if (error) reject(error);
      else resolve(stdout);
    });
  });
  assert.equal(out.trim(), "1.23.3");
});

test("discovery still finds at least 186 modules in 1.23.3", async () => {
  const modules = await discoverModules(root);
  assert.ok(modules.length >= 186, `expected at least 186 modules, got ${modules.length}`);
});

test("compact banner uses solid strokes only and fits narrow terminals", () => {
  const lines = COMPACT_BANNER.split("\n");
  assert.equal(lines.length, 8);
  assert.ok(Math.max(...lines.map((line) => line.length)) <= 49);
  for (const line of lines) {
    assert.match(line, /^[ /\\_|]*$/);
  }
  assert.equal(selectBanner(60), COMPACT_BANNER);
  assert.equal(selectBanner(51), COMPACT_BANNER);
  assert.equal(selectBanner(50), PLAIN_BANNER);
});

test("prompt parses commands with args and rejects unknown ones", () => {
  assert.deepEqual(parsePromptCommand("help"), { name: "help", args: [] });
  assert.deepEqual(parsePromptCommand("  run web/nikto example.com  "), {
    name: "run",
    args: ["web/nikto", "example.com"],
  });
  assert.deepEqual(parsePromptCommand("MODULES LIST"), { name: "modules", args: ["LIST"] });
  assert.deepEqual(parsePromptCommand("update core"), { name: "update", args: ["core"] });
  assert.equal(parsePromptCommand(""), null);
  assert.equal(parsePromptCommand("   "), null);
  assert.ok(isKnownPromptCommand("doctor"));
  assert.ok(isKnownPromptCommand("QUIT"));
  assert.ok(isKnownPromptCommand("install"));
  assert.ok(isKnownPromptCommand("pkg"));
  assert.deepEqual(parsePromptCommand("install nuclei httpx"), {
    name: "install",
    args: ["nuclei", "httpx"],
  });
  assert.deepEqual(parsePromptCommand("update tools"), { name: "update", args: ["tools"] });
  assert.ok(!isKnownPromptCommand("explode"));
});

test("command palette lists every category, module and command, and filters live", async () => {
  const modules = await discoverModules(root);
  assert.ok(modules.length >= 186);
  const entries = buildPaletteEntries(CATEGORIES, modules);
  assert.equal(entries.filter((entry) => entry.kind === "category").length, 22);
  assert.ok(entries.filter((entry) => entry.kind === "module").length >= 186);
  assert.deepEqual(
    entries.filter((entry) => entry.kind === "command").map((entry) => entry.label),
    PALETTE_COMMANDS.map((entry) => entry.label),
  );
  const nikto = entries.find((entry) => entry.id === "web/nikto");
  assert.ok(nikto);
  assert.equal(nikto.kind, "module");
  assert.ok(nikto.detail);
  assert.ok(nikto.hint);
  const filtered = filterPaletteEntries(entries, "nikto");
  assert.ok(filtered.length >= 1);
  assert.ok(
    filtered.every(
      (entry) =>
        entry.label.toLowerCase().includes("nikto") ||
        (entry.detail ?? "").toLowerCase().includes("nikto"),
    ),
  );
  assert.equal(filterPaletteEntries(entries, "zzz-no-such-thing").length, 0);
  const rows = paletteRows(filterPaletteEntries(entries, ""), 0);
  assert.equal(rows[0].kind, "header");
  assert.equal(rows[0].text, "Categories");
  assert.equal(rows.filter((row) => row.kind === "entry").length, 10);
  assert.equal(rows[rows.length - 1].kind, "more");
  assert.ok(rows[rows.length - 1].text.includes("more"));
  assert.equal(rows.find((row) => row.kind === "entry")?.selected, true);
});

test("command palette scrolls so the selected entry stays visible (v1.23.2 regression)", async () => {
  const modules = await discoverModules(root);
  const entries = buildPaletteEntries(CATEGORIES, modules);
  const filtered = filterPaletteEntries(entries, "");
  const total = filtered.length;
  assert.ok(total > 10);
  for (const selected of [10, 15, 100, total - 1]) {
    const rows = paletteRows(filtered, selected);
    const entryRows = rows.filter((row) => row.kind === "entry");
    assert.equal(entryRows.length, 10);
    const selectedRows = entryRows.filter((row) => row.selected);
    assert.equal(selectedRows.length, 1);
    assert.equal(selectedRows[0].entry, filtered[selected]);
    assert.notEqual(entryRows[0].entry, filtered[0]);
    assert.ok(rows.some((row) => row.kind === "more" && row.text.includes("above")));
  }
  const top = paletteRows(filtered, 0);
  assert.equal(top[0].kind, "header");
  assert.equal(top[0].text, "Categories");
  assert.equal(top.filter((row) => row.kind === "entry").length, 10);
  assert.equal(top.find((row) => row.kind === "entry")?.selected, true);
  assert.equal(top.some((row) => row.kind === "more" && row.text.includes("above")), false);
});

test("command palette lines never leak dim or color into the next row (v1.23.3 regression)", async () => {
  const modules = await discoverModules(root);
  const entries = buildPaletteEntries(CATEGORIES, modules);
  const filtered = filterPaletteEntries(entries, "");
  assert.ok(filtered.length > 30);
  // SGR style in effect at the end of a rendered line. Every palette
  // box line must end in the default state, or the style leaks into
  // the next line (a long module description truncated inside its dim
  // span used to turn every following label gray).
  const endState = (line) => {
    const state = { dim: false, fg: null, bg: false };
    for (const match of line.matchAll(/\x1b\[([0-9;]*)m/g)) {
      const code = match[1];
      if (code === "0" || code === "") state.dim = false, state.fg = null, state.bg = false;
      else if (code === "2") state.dim = true;
      else if (code.startsWith("48;")) state.bg = true;
      else if (code === "30") state.fg = "black";
      else if (code === "36") state.fg = "cyan";
    }
    return state;
  };
  // SGR style in effect at the first visible character of a box line's
  // label, scanning the whole line so the carried state stays exact.
  const labelState = (line) => {
    const state = { dim: false, fg: null, bg: false };
    let found = null;
    let seenBar = false;
    for (let i = 0; i < line.length; ) {
      if (line[i] === "\x1b" && line[i + 1] === "[") {
        const end = line.indexOf("m", i);
        const code = line.slice(i + 2, end);
        if (code === "0" || code === "") state.dim = false, state.fg = null, state.bg = false;
        else if (code === "2") state.dim = true;
        else if (code.startsWith("48;")) state.bg = true;
        else if (code === "30") state.fg = "black";
        else if (code === "36") state.fg = "cyan";
        i = end + 1;
        continue;
      }
      if (!seenBar && line[i] === "│") {
        seenBar = true;
        i += 1;
        continue;
      }
      if (seenBar && found === null && line[i] !== " ") {
        found = { ...state };
      }
      i += 1;
    }
    return found;
  };
  for (const columns of [40, 80]) {
    for (const selected of [0, 20, 30, filtered.length - 1]) {
      const display = paletteRows(filtered, selected);
      const lines = paletteBoxLines(display, columns, "");
      assert.equal(lines.length, display.length + 5);
      for (const line of lines) {
        assert.deepEqual(endState(line), { dim: false, fg: null, bg: false });
      }
      display.forEach((row, i) => {
        const line = lines[3 + i];
        if (row.kind !== "entry") return;
        if (row.selected) {
          // The selected row keeps its teal background by design.
          assert.equal(labelState(line).bg, true);
        } else {
          // A plain entry label always renders in the default color,
          // even right after a long-description module entry.
          assert.deepEqual(
            labelState(line),
            { dim: false, fg: null, bg: false },
            `label of ${row.text} must not be dim at columns=${columns} selected=${selected}`,
          );
        }
      });
    }
  }
});

test("auto doctor counts tools from the manifests and caches the result", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cantarella-fakebin-"));
  await writeFakeBinary(dir, "canta-fake-tool-a", "#!/bin/sh\necho fake-a 1.0\n");
  const oldPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    const modules = [
      { manifest: { id: "web/a", external_tools: [{ name: "A", command: "canta-fake-tool-a" }] } },
      { manifest: { id: "web/b", external_tools: [{ name: "B", command: "canta-no-such-tool-xyz" }] } },
      { manifest: { id: "lab/c", external_tools: [] } },
    ];
    const counts = await countExternalTools(modules);
    assert.deepEqual(counts, { ready: 1, total: 2 });
    const checked = await checkToolCommands([
      { name: "A", command: "canta-fake-tool-a" },
      { name: "B", command: "canta-no-such-tool-xyz" },
    ]);
    assert.deepEqual(checked, [
      { name: "A", command: "canta-fake-tool-a", ready: true },
      { name: "B", command: "canta-no-such-tool-xyz", ready: false },
    ]);
  } finally {
    process.env.PATH = oldPath;
  }
});

test("auto doctor runs only when the cached check is stale", async () => {
  const oldHome = process.env.CANTA_HOME;
  process.env.CANTA_HOME = await mkdtemp(path.join(os.tmpdir(), "cantarella-doctor-"));
  try {
    assert.equal(doctorCheckDue(null), true);
    const mods = [{ manifest: { id: "lab/hello", kind: "native" } }];
    const fresh = await refreshUiCache(root, "1.22.0", mods, {
      tools: { ready: 3, total: 5 },
      tools_checked_at: new Date().toISOString(),
    });
    assert.deepEqual(fresh.tools, { ready: 3, total: 5 });
    assert.ok(fresh.tools_checked_at);
    assert.equal(doctorCheckDue(fresh), false);
    assert.equal(doctorCheckDue(fresh, Date.now() + DOCTOR_CHECK_INTERVAL_MS + 1000), true);
    const header = renderMainHeader({
      version: "1.22.0",
      modules: { total: 186, wrappers: 127, native: 59 },
      tools: fresh.tools,
      update: "unknown",
      columns: 60,
      color: false,
    });
    assert.ok(header.includes("External tools: 3/5 ready"));
  } finally {
    if (oldHome === undefined) delete process.env.CANTA_HOME;
    else process.env.CANTA_HOME = oldHome;
  }
});

test("full clear wipes the screen and the scrollback buffer", () => {
  assert.ok(CLEAR_SCREEN_FULL.includes("\x1b[2J"));
  assert.ok(CLEAR_SCREEN_FULL.includes("\x1b[3J"));
  assert.ok(CLEAR_SCREEN_FULL.includes("\x1b[H"));
});

test("debounce collapses a burst of resize events into one redraw", async () => {
  let calls = 0;
  const redraw = debounce(() => {
    calls += 1;
  }, 50);
  redraw();
  redraw();
  redraw();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(calls, 0);
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(calls, 1);
});

test("gui page has the redesigned sidebar, views, clock and palette", async () => {
  const { PAGE } = await import("../packages/gui/dist/page.js");
  for (const item of ["Dashboard", "Categories", "All Modules", "Log", "Help", "Settings", "Stop GUI"]) {
    assert.ok(PAGE.includes(item), `missing sidebar item ${item}`);
  }
  for (const id of ["view-dashboard", "view-categories", "view-modules", "view-log", "view-log-detail", "view-help", "view-settings"]) {
    assert.ok(PAGE.includes(`id="${id}"`), `missing view ${id}`);
  }
  assert.ok(PAGE.includes('id="clockTime"'));
  assert.ok(PAGE.includes('id="clockDate"'));
  assert.ok(PAGE.includes('id="palette"'));
  assert.ok(PAGE.includes('@keyframes marquee'));
  assert.ok(PAGE.includes('sev-critical') && PAGE.includes('sev-high') && PAGE.includes('sev-low') && PAGE.includes('sev-medium'));
  assert.ok(PAGE.includes('max-width: 860px'));
  assert.ok(PAGE.includes('id="collapseBtn"'));
  assert.ok(PAGE.includes('detail-labels'));
  assert.ok(PAGE.includes('Back to Logs'));
  assert.ok(PAGE.includes('outputText'));
  assert.ok(PAGE.includes('/api/runs'));
});

test("gui page inline script parses without syntax errors", async () => {
  const { PAGE } = await import("../packages/gui/dist/page.js");
  const start = PAGE.indexOf("<script>");
  const end = PAGE.indexOf("</script>");
  assert.ok(start !== -1 && end > start);
  new Function(PAGE.slice(start + "<script>".length, end));
});

test("runner records started_at and timestamps every event", async () => {
  const modules = await discoverModules(root);
  const hello = findModule(modules, "hello");
  const outcome = await runModule(root, hello, "example.com");
  const results = JSON.parse(await readFile(outcome.resultsPath, "utf8"));
  assert.ok(results.started_at);
  assert.ok(new Date(results.started_at).getTime() <= new Date(results.finished_at).getTime());
  assert.ok(results.events.length > 0);
  for (const event of results.events) assert.ok(typeof event.at === "string");
});

test("gui server lists runs with findings and serves a complete log detail", async () => {
  const { createGuiServer } = await import("../packages/gui/dist/index.js");
  const server = createGuiServer(root);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const started = await (await fetch(`${base}/api/run`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ module_id: "hello", target: "example.com", options: {} }),
    })).json();
    let job;
    for (let i = 0; i < 40; i += 1) {
      job = await (await fetch(`${base}/api/jobs/${started.job_id}`)).json();
      if (job.status !== "running") break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(job.status, "completed");
    assert.ok(job.events.length > 0);
    assert.ok(typeof job.events[0].at === "string", "events carry timestamps");
    const runs = await (await fetch(`${base}/api/runs?limit=5`)).json();
    const mine = runs.runs.find((r) => r.module_id === "hello");
    assert.ok(mine, "run appears in the log list");
    assert.equal(typeof mine.findings, "number");
    assert.ok(mine.duration_ms != null && mine.started_at != null);
    const detail = await (await fetch(`${base}/api/runs/${started.job_id}`)).json();
    assert.ok(Array.isArray(detail.results.events) && detail.results.events.length > 0);
    assert.ok(detail.results.started_at);
    assert.equal(detail.record.run_id, mine.run_id, "detail serves the stored run, not the in-memory job id");
    const missing = await fetch(`${base}/api/runs/nope-not-real`);
    assert.equal(missing.status, 404);
    const status = await (await fetch(`${base}/api/status?update=0`)).json();
    assert.equal(status.update_message, "");
    assert.ok(typeof status.workspace === "string" && status.workspace.length > 0);
    assert.ok(status.modules.length >= 186);
  } finally {
    server.close();
  }
});

test("gui stop endpoint calls the stop handler instead of exiting the test process", async () => {
  const { createGuiServer } = await import("../packages/gui/dist/index.js");
  let stopped = false;
  const server = createGuiServer(root, { onStop: () => { stopped = true; } });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const res = await fetch(`${base}/api/stop`, { method: "POST" });
    assert.equal(res.status, 200);
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(stopped, true);
  } finally {
    server.close();
  }
});

test("wrapText never lets a line run past the terminal width", () => {
  const url = "URL: http://127.0.0.1:7331";
  const lines = wrapText(url, 40);
  assert.deepEqual(lines, [url]);
  const long = "Cantarella GUI: http://127.0.0.1:7331";
  const narrow = wrapText(long, 20);
  for (const line of narrow) assert.ok(line.length <= 20, line);
  assert.equal(narrow.join("").replace(/\s+/g, ""), long.replace(/\s+/g, ""));
  assert.deepEqual(wrapText("short line", 80), ["short line"]);
  assert.deepEqual(wrapText("", 40), [""]);
});

test("gui openers pick the right command per platform", () => {
  const termux = { TERMUX_VERSION: "0.118.0", PREFIX: "/data/data/com.termux/files/usr" };
  assert.deepEqual(browserOpener("linux", termux, "http://127.0.0.1:7331"), {
    command: "termux-open-url",
    args: ["http://127.0.0.1:7331"],
  });
  assert.deepEqual(browserOpener("darwin", {}, "http://127.0.0.1:7331"), {
    command: "open",
    args: ["http://127.0.0.1:7331"],
  });
  assert.deepEqual(browserOpener("win32", {}, "http://127.0.0.1:7331"), {
    command: "cmd",
    args: ["/c", "start", "", "http://127.0.0.1:7331"],
  });
  assert.deepEqual(browserOpener("linux", {}, "http://127.0.0.1:7331"), {
    command: "xdg-open",
    args: ["http://127.0.0.1:7331"],
  });
  assert.equal(browserOpener("sunos", {}, "http://127.0.0.1:7331"), null);
  const mac = appOpener("darwin", {}, "http://127.0.0.1:7331");
  assert.equal(mac.mode, "app-window");
  assert.ok(mac.spec.args.some((arg) => arg === "--app=http://127.0.0.1:7331"));
  const lin = appOpener("linux", {}, "http://127.0.0.1:7331");
  assert.equal(lin.mode, "app-window");
  assert.equal(lin.spec.command, "google-chrome");
  assert.ok(lin.spec.args.includes("--app=http://127.0.0.1:7331"));
  const win = appOpener("win32", {}, "http://127.0.0.1:7331");
  assert.equal(win.mode, "app-window");
  assert.ok(win.spec.args.some((arg) => arg === "--app=http://127.0.0.1:7331"));
  const and = appOpener("linux", termux, "http://127.0.0.1:7331");
  assert.equal(and.mode, "chooser");
  assert.equal(and.spec.command, "termux-open");
  assert.match(and.hint, /home screen/);
  const other = appOpener("sunos", {}, "http://127.0.0.1:7331");
  assert.equal(other.mode, "hint");
  assert.equal(parseGuiArgs([]).port, 7331);
  assert.equal(parseGuiArgs([]).app, false);
  assert.deepEqual(parseGuiArgs(["--port", "8080", "--app"]), { port: 8080, app: true });
  assert.equal(parseGuiArgs(["--port", "nope"]).port, 7331);
});

test("gui server serves the PWA manifest, icon, and dvh page", async () => {
  const { createGuiServer } = await import("../packages/gui/dist/index.js");
  const server = createGuiServer(root);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const manifestRes = await fetch(`${base}/manifest.webmanifest`);
    assert.equal(manifestRes.status, 200);
    assert.match(manifestRes.headers.get("content-type"), /application\/manifest\+json/);
    const manifest = await manifestRes.json();
    assert.equal(manifest.name, "Cantarella Framework");
    assert.equal(manifest.short_name, "Cantarella");
    assert.equal(manifest.display, "standalone");
    assert.equal(manifest.start_url, "/");
    assert.equal(manifest.theme_color, "#0b0f14");
    assert.ok(manifest.icons.some((icon) => icon.src === "/icon.svg"));
    const iconRes = await fetch(`${base}/icon.svg`);
    assert.equal(iconRes.status, 200);
    assert.match(iconRes.headers.get("content-type"), /image\/svg\+xml/);
    assert.match(await iconRes.text(), /<svg/);
    const page = await (await fetch(`${base}/`)).text();
    assert.match(page, /100dvh/);
    assert.match(page, /rel="manifest"/);
    assert.match(page, /viewport-fit=cover/);
    assert.match(page, /theme-color/);
    assert.match(page, /display-mode: standalone/);
    assert.match(page, /add Cantarella to your home screen/i);
    assert.match(page, /cat-chevron/);
    assert.match(page, /cat-mods/);
    assert.match(page, /mobileExpandedCategory/);
    assert.match(page, /pwa-hint/);
  } finally {
    server.close();
  }
});

test("isLocalRequest trusts the loopback peer and still blocks a non-local Origin", async () => {
  const { isLocalRequest } = await import("../packages/gui/dist/index.js");
  const req = (remote, headers) => ({ socket: { remoteAddress: remote }, headers });
  const loopback = (headers) => req("127.0.0.1", headers);
  assert.equal(isLocalRequest(loopback({ host: "127.0.0.1:7331", "sec-fetch-site": "same-site" })).ok, true);
  assert.equal(isLocalRequest(loopback({ host: "127.0.0.1:7331", "sec-fetch-site": "cross-site" })).ok, true);
  assert.equal(isLocalRequest(loopback({ host: "127.0.0.1:7331", "sec-fetch-site": "same-origin" })).ok, true);
  assert.equal(isLocalRequest(loopback({ host: "127.0.0.1:7331", "sec-fetch-site": "none" })).ok, true);
  assert.equal(isLocalRequest(loopback({ host: "127.0.0.1:7331" })).ok, true);
  assert.equal(isLocalRequest(req("::1", { host: "[::1]:7331", "sec-fetch-site": "cross-site" })).ok, true);
  assert.equal(isLocalRequest(req("::ffff:127.0.0.1", { host: "127.0.0.1:7331" })).ok, true);
  assert.equal(isLocalRequest(loopback({ host: "127.0.0.1:7331", origin: "http://127.0.0.1:7331" })).ok, true);
  assert.equal(isLocalRequest(loopback({ host: "127.0.0.1:7331", origin: "http://localhost:7331" })).ok, true);
  assert.equal(isLocalRequest(loopback({ host: "127.0.0.1:7331", origin: "https://evil.example.com" })).ok, false);
  assert.equal(isLocalRequest(loopback({ host: "127.0.0.1:7331", origin: "not a url" })).ok, false);
  assert.equal(isLocalRequest(req("192.168.1.5", { host: "evil.example.com", "sec-fetch-site": "same-origin" })).ok, false);
  assert.equal(isLocalRequest(req("192.168.1.5", { host: "127.0.0.1:7331", "sec-fetch-site": "cross-site" })).ok, false);
  assert.equal(isLocalRequest(req("192.168.1.5", { host: "127.0.0.1:7331", "sec-fetch-site": "same-site" })).ok, true);
  assert.equal(isLocalRequest(req("192.168.1.5", { host: "127.0.0.1:7331", origin: "https://evil.example.com" })).ok, false);
});

test("gui server answers loopback navigations with any fetch site and still rejects a non-local Origin", async () => {
  const http = await import("node:http");
  const { createGuiServer } = await import("../packages/gui/dist/index.js");
  const server = createGuiServer(root);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const rawGet = (headers) =>
    new Promise((resolve, reject) => {
      const request = http.request(base, { method: "GET", headers }, (response) => {
        response.resume();
        response.on("end", () => resolve(response.statusCode));
      });
      request.on("error", reject);
      request.end();
    });
  try {
    assert.equal(await rawGet({ "sec-fetch-site": "same-site" }), 200);
    assert.equal(await rawGet({ "sec-fetch-site": "cross-site" }), 200);
    assert.equal(await rawGet({ "sec-fetch-site": "same-origin" }), 200);
    assert.equal(await rawGet({ "sec-fetch-site": "none" }), 200);
    assert.equal(await rawGet({ origin: "http://127.0.0.1:7331" }), 200);
    assert.equal(await rawGet({ origin: "http://localhost:7331", "sec-fetch-site": "cross-site" }), 200);
    assert.equal(await rawGet({ origin: "https://evil.example.com" }), 403);
  } finally {
    server.close();
  }
});

test("gui screen starts stopped, starts on open, and flips to stopped when the web page stops it", async () => {
  const { spawn } = await import("node:child_process");
  const home = await mkdtemp(path.join(os.tmpdir(), "cantarella-pty-home-"));
  const cli = path.join(root, "packages/cli/dist/cli.js");
  const child = spawn("script", ["-qec", `stty cols 40 rows 24; node ${cli}`, "/dev/null"], {
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, HOME: home, CANTA_HOME: path.join(home, ".cantarella"), TERM: "xterm-256color" },
  });
  let output = "";
  child.stdout.on("data", (chunk) => {
    output += chunk.toString("utf8");
  });
  child.stderr.on("data", (chunk) => {
    output += chunk.toString("utf8");
  });
  const plain = () => output.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
  const latestStatus = () => {
    const found = [...plain().matchAll(/Status: (running|stopped)/g)];
    return found.length ? found[found.length - 1][1] : null;
  };
  const waitForText = (text, timeoutMs = 60000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        if (plain().includes(text)) {
          clearInterval(timer);
          resolve();
        } else if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(new Error(`timed out waiting for ${JSON.stringify(text)}; output tail:\n${plain().slice(-1500)}`));
        }
      }, 200);
    });
  const waitForStatus = (want, timeoutMs = 60000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      let pressedContinue = false;
      const timer = setInterval(() => {
        if (latestStatus() === want) {
          clearInterval(timer);
          resolve();
          return;
        }
        if (!pressedContinue && plain().includes("Could not open a browser")) {
          pressedContinue = true;
          child.stdin.write("\r");
        }
        if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(
            new Error(`timed out waiting for Status: ${want}; last status ${latestStatus()}; output tail:\n${plain().slice(-1500)}`),
          );
        }
      }, 200);
    });
  const exited = new Promise((resolve) => child.once("exit", (code) => resolve(code)));
  try {
    await waitForText("canta >");
    child.stdin.write("gui\r");
    await waitForStatus("stopped");
    child.stdin.write("\r");
    await waitForStatus("running");
    const stop = await fetch("http://127.0.0.1:7331/api/stop", { method: "POST" });
    assert.equal(stop.status, 200);
    await waitForStatus("stopped");
    for (const line of plain().split("\n")) {
      if (line.includes("http://127.0.0.1:7331")) assert.ok(line.length <= 40, line);
    }
    child.stdin.write("4\r");
    await new Promise((resolve) => setTimeout(resolve, 2000));
    child.stdin.write("q");
    const code = await Promise.race([
      exited,
      new Promise((resolve) => setTimeout(() => resolve(null), 15000)),
    ]);
    if (code === null) {
      child.stdin.write("");
      const second = await Promise.race([
        exited,
        new Promise((resolve) => setTimeout(() => resolve(null), 15000)),
      ]);
      assert.notEqual(second, null, "CLI did not exit after quit");
    }
    assert.match(plain(), /Thanks for using Cantarella Framework/);
  } finally {
    if (child.exitCode === null) child.kill("SIGKILL");
  }
});

// ---------------------------------------------------------------------------
// Tool install manager (v1.23.0)
// ---------------------------------------------------------------------------

const LINUX = detectPlatform({
  platform: "linux",
  procVersion: "Linux version 6.8.0-generic",
  osRelease: 'ID=ubuntu\nNAME="Ubuntu"\n',
});
const MACOS = detectPlatform({ platform: "darwin" });
const WSL_PLATFORM = detectPlatform({
  platform: "linux",
  procVersion: "Linux version 5.15.90.1-microsoft-standard-WSL2",
  osRelease: 'ID=debian\nNAME="Debian GNU/Linux"\n',
});
const WINDOWS = detectPlatform({ platform: "win32" });
const TERMUX = detectPlatform({
  platform: "linux",
  env: { PREFIX: "/data/data/com.termux/files/usr", TERMUX_VERSION: "0.118.0" },
  procVersion: "Linux version 6.1.0-android",
  osRelease: "ID=termux\nNAME=\"Termux\"\n",
});

function fakeInstallModules() {
  return [
    {
      manifest: {
        id: "web/fake-a",
        category: "web",
        kind: "wrapper",
        external_tools: [
          {
            name: "Fake A",
            command: "canta-fake-a",
            install_hint: "go install example.com/canta-fake-a",
            install: {
              linux: { source: "go", module: "example.com/canta-fake-a" },
              macos: { source: "go", module: "example.com/canta-fake-a" },
              termux: { source: "go", module: "example.com/canta-fake-a" },
              wsl: { source: "go", module: "example.com/canta-fake-a" },
            },
          },
        ],
      },
    },
    {
      manifest: {
        id: "web/fake-b",
        category: "web",
        kind: "wrapper",
        external_tools: [
          {
            name: "Fake B",
            command: "canta-fake-b",
            install_hint: "apt install canta-fake-b",
            install: {
              linux: { source: "apt", package: "canta-fake-b" },
              macos: { source: "brew", package: "canta-fake-b" },
              termux: { source: "pkg", package: "canta-fake-b" },
              wsl: { source: "apt", package: "canta-fake-b" },
            },
          },
        ],
      },
    },
    {
      manifest: {
        id: "web/fake-c",
        category: "web",
        kind: "wrapper",
        external_tools: [
          {
            name: "Fake C",
            command: "canta-fake-c",
            install_hint: "manual",
            install: {
              linux: { source: "manual", note: "Download it from the vendor site." },
              macos: { source: "manual", note: "Download it from the vendor site." },
              termux: { source: "manual", note: "Download it from the vendor site." },
              wsl: { source: "manual", note: "Download it from the vendor site." },
            },
          },
        ],
      },
    },
    {
      manifest: {
        id: "web/fake-d",
        category: "web",
        kind: "wrapper",
        external_tools: [
          {
            name: "Fake D",
            command: "canta-fake-d",
            install_hint: "apt install canta-fake-d",
            install: {
              linux: { source: "apt", package: "canta-fake-d" },
              macos: { source: "brew", package: "canta-fake-d" },
              termux: { source: "pkg", package: "canta-fake-d" },
              wsl: { source: "apt", package: "canta-fake-d" },
            },
          },
        ],
      },
    },
  ];
}

test("every external tool in the repo has a valid install recipe", async () => {
  const modules = await discoverModules(root);
  const tools = collectInstallableTools(modules);
  assert.equal(tools.length, 126, `expected 126 distinct commands, got ${tools.length}`);
  for (const tool of tools) {
    assert.ok(tool.recipe !== null, `${tool.command} has no install recipe`);
  }
  const withoutRecipe = tools.filter((tool) => tool.recipe === null);
  assert.equal(withoutRecipe.length, 0);
  const missingSource = tools.filter((tool) => tool.recipe !== null && !tool.recipe.linux);
  assert.equal(missingSource.length, 0);
});

test("install recipe schema rejects bad recipes", () => {
  assert.throws(
    () => validateToolInstall({ linux: { source: "winget", package: "x" } }),
    /invalid install source/,
  );
  assert.throws(
    () => validateToolInstall({ linux: { source: "apt" } }),
    /has no package name/,
  );
  assert.throws(
    () => validateToolInstall({ linux: { source: "go" } }),
    /has no module path/,
  );
  assert.throws(
    () => validateToolInstall({ linux: { source: "github" } }),
    /has no owner\/repo/,
  );
  assert.throws(
    () => validateToolInstall({ linux: { source: "manual" } }),
    /has no instructions/,
  );
  assert.throws(
    () => validateToolInstall({ linux: { source: "apt", package: "x", note: "  " } }),
    /has an empty note/,
  );
  assert.throws(
    () => validateToolInstall({ windows: { source: "apt", package: "x" } }),
    /unknown key/,
  );
  assert.throws(
    () =>
      validateToolInstall({
        linux: {
          source: "apt",
          package: "x",
          fallback: { source: "go", module: "example.com/x", fallback: { source: "apt", package: "y" } },
        },
      }),
    /must not have its own fallback/,
  );
  assert.throws(
    () => validateToolInstall({ linux: { available: false } }),
    /has no reason/,
  );
  assert.doesNotThrow(() =>
    validateToolInstall({
      linux: { source: "apt", package: "nmap" },
      macos: { source: "brew", package: "nmap" },
      termux: { source: "pkg", package: "nmap" },
      wsl: { source: "apt", package: "nmap" },
      warning: "Needs a network.",
    }),
  );
  assert.doesNotThrow(() =>
    validateToolInstall({
      linux: { available: false, reason: "Needs real wifi hardware." },
      macos: { available: false, reason: "Needs real wifi hardware." },
      termux: { available: false, reason: "Needs real wifi hardware." },
      wsl: { available: false, reason: "Needs real wifi hardware." },
      warning: "Needs real wifi hardware.",
    }),
  );
});

test("platform detection covers linux, macos, termux, wsl and windows", () => {
  assert.equal(LINUX.os, "linux");
  assert.equal(LINUX.key, "linux");
  assert.equal(LINUX.distro, "ubuntu");
  assert.equal(LINUX.wsl, false);
  assert.equal(MACOS.os, "macos");
  assert.equal(MACOS.key, "macos");
  assert.equal(TERMUX.os, "termux");
  assert.equal(TERMUX.key, "termux");
  assert.equal(WSL_PLATFORM.os, "linux");
  assert.equal(WSL_PLATFORM.wsl, true);
  assert.equal(WSL_PLATFORM.key, "wsl");
  assert.equal(WINDOWS.os, "windows");
  assert.equal(WINDOWS.key, "wsl");
});

test("resolveInstallStep honours per-platform availability", async () => {
  const modules = fakeInstallModules();
  const tools = collectInstallableTools(modules);
  const fakeA = tools.find((tool) => tool.command === "canta-fake-a");
  const fakeC = tools.find((tool) => tool.command === "canta-fake-c");
  assert.ok(fakeA);
  assert.ok(fakeC);
  assert.deepEqual(resolveInstallStep(fakeA, LINUX), {
    kind: "step",
    step: { source: "go", module: "example.com/canta-fake-a" },
  });
  assert.equal(resolveInstallStep(fakeC, LINUX).kind, "manual");
  const noRecipe = { name: "None", command: "canta-none", categories: ["web"], recipe: null };
  assert.deepEqual(resolveInstallStep(noRecipe, LINUX), { kind: "none", hint: undefined });
  const wireless = collectInstallableTools(await discoverModules(root)).find(
    (tool) => tool.command === "aircrack-ng",
  );
  assert.ok(wireless, "aircrack-ng must be in the picker");
  assert.deepEqual(resolveInstallStep(wireless, WSL_PLATFORM), {
    kind: "unavailable",
    reason: "Needs real wifi hardware",
  });
});

test("wireless tools carry the hardware warning on every platform", async () => {
  const tools = collectInstallableTools(await discoverModules(root));
  const wifi = ["aircrack-ng", "wifite", "reaver", "hcxdumptool", "kismetdb", "bettercap"];
  for (const command of wifi) {
    const tool = tools.find((entry) => entry.command === command);
    assert.ok(tool, `${command} missing from the picker`);
    assert.ok(tool.recipe?.warning, `${command} has no warning`);
    assert.match(tool.recipe.warning, /wifi hardware/);
    assert.deepEqual(resolveInstallStep(tool, WSL_PLATFORM).kind, "unavailable");
  }
  const arpScan = tools.find((entry) => entry.command === "arp-scan");
  assert.ok(arpScan, "arp-scan missing from the picker");
  assert.ok(arpScan.recipe?.warning, "arp-scan has no warning");
  assert.match(arpScan.recipe.warning, /raw socket/);
  assert.deepEqual(resolveInstallStep(arpScan, WSL_PLATFORM).kind, "unavailable");
});

test("install command builder covers every source", () => {
  const linux = detectPlatform({
    platform: "linux",
    procVersion: "Linux version 6.8.0-generic",
    osRelease: 'ID=ubuntu\nNAME="Ubuntu"\n',
  });
  const apt = buildInstallCommands({ source: "apt", package: "nmap" }, linux);
  assert.deepEqual(apt.commands, [["sudo", "apt-get", "install", "-y", "nmap"]]);
  assert.equal(apt.needsSudo, true);
  assert.equal(apt.prerequisite, null);
  assert.deepEqual(buildInstallCommands({ source: "brew", package: "nmap" }, MACOS).commands, [
    ["brew", "install", "nmap"],
  ]);
  assert.deepEqual(buildInstallCommands({ source: "pkg", package: "nmap" }, TERMUX).commands, [
    ["pkg", "install", "-y", "nmap"],
  ]);
  const go = buildInstallCommands(
    { source: "go", module: "github.com/projectdiscovery/nuclei/v3/cmd/nuclei" },
    linux,
  );
  assert.deepEqual(go.commands, [
    ["go", "install", "github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest"],
  ]);
  assert.ok(go.prerequisite !== null, "go install needs a Go prerequisite on linux");
  assert.deepEqual(buildInstallCommands({ source: "pipx", package: "sqlmap" }, linux).commands, [
    ["pipx", "install", "sqlmap"],
  ]);
  assert.deepEqual(buildInstallCommands({ source: "npm", package: "some-cli" }, linux).commands, [
    ["npm", "install", "-g", "some-cli"],
  ]);
  assert.deepEqual(buildInstallCommands({ source: "cargo", package: "ripgrep" }, linux).commands, [
    ["cargo", "install", "ripgrep"],
  ]);
  assert.deepEqual(buildInstallCommands({ source: "gem", package: "wpscan" }, linux).commands, [
    ["gem", "install", "wpscan"],
  ]);
  assert.deepEqual(buildInstallCommands({ source: "github", repo: "x/y" }, linux).commands, []);
  assert.deepEqual(
    buildInstallCommands({ source: "manual", note: "do it yourself" }, linux).commands,
    [],
  );
  assert.equal(sourceLabel("apt"), "apt");
  assert.equal(sourceLabel("github"), "GitHub release");
  assert.equal(sourceLabel("go"), "Go");
  assert.equal(sourceLabel("pipx"), "pipx");
});

test("update command builder covers every source", () => {
  assert.deepEqual(buildUpdateCommands({ source: "apt", package: "nmap" }, LINUX), [
    ["sudo", "apt-get", "install", "-y", "--only-upgrade", "nmap"],
  ]);
  assert.deepEqual(buildUpdateCommands({ source: "brew", package: "nmap" }, MACOS), [
    ["brew", "upgrade", "nmap"],
  ]);
  assert.deepEqual(buildUpdateCommands({ source: "go", module: "example.com/tool" }, LINUX), [
    ["go", "install", "example.com/tool@latest"],
  ]);
  assert.deepEqual(buildUpdateCommands({ source: "pipx", package: "sqlmap" }, LINUX), [
    ["pipx", "upgrade", "sqlmap"],
  ]);
  assert.deepEqual(buildUpdateCommands({ source: "npm", package: "some-cli" }, LINUX), [
    ["npm", "update", "-g", "some-cli"],
  ]);
  assert.deepEqual(buildUpdateCommands({ source: "cargo", package: "ripgrep" }, LINUX), [
    ["cargo", "install", "ripgrep"],
  ]);
  assert.deepEqual(buildUpdateCommands({ source: "gem", package: "wpscan" }, LINUX), [
    ["gem", "update", "wpscan"],
  ]);
  assert.deepEqual(buildUpdateCommands({ source: "github", repo: "x/y" }, LINUX), []);
  assert.deepEqual(buildUpdateCommands({ source: "manual", note: "do it yourself" }, LINUX), []);
});

// Go install builder never doubles @latest (v1.23.1 regression: v1.23.0
// manifests shipped Go module fields already ending in @latest, while
// the builders appended @latest themselves, producing module@latest@latest).
test("go install builder strips a trailing @latest from the module path", () => {
  assert.equal(
    stripGoModuleVersion("github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest"),
    "github.com/projectdiscovery/nuclei/v3/cmd/nuclei",
  );
  assert.equal(
    stripGoModuleVersion("github.com/projectdiscovery/nuclei/v3/cmd/nuclei"),
    "github.com/projectdiscovery/nuclei/v3/cmd/nuclei",
  );
  assert.deepEqual(
    buildInstallCommands(
      { source: "go", module: "github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest" },
      LINUX,
    ).commands,
    [["go", "install", "github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest"]],
  );
  assert.deepEqual(
    buildUpdateCommands(
      { source: "go", module: "github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest" },
      LINUX,
    ),
    [["go", "install", "github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest"]],
  );
});

test("no repo go module field ends in @latest", async () => {
  const modules = await discoverModules(root);
  const bad = [];
  const walk = (value, where) => {
    if (Array.isArray(value)) {
      value.forEach((entry, index) => walk(entry, `${where}[${index}]`));
      return;
    }
    if (value !== null && typeof value === "object") {
      if (value.source === "go" && typeof value.module === "string") {
        if (value.module.endsWith("@latest")) bad.push(`${where}: ${value.module}`);
      }
      for (const [key, entry] of Object.entries(value)) walk(entry, `${where}.${key}`);
    }
  };
  for (const { manifest } of modules) {
    for (const tool of manifest.external_tools ?? []) {
      walk(tool.install, `${manifest.id}/${tool.command}`);
    }
  }
  assert.deepEqual(bad, []);
});

test("real nuclei recipe on Termux builds a single @latest go install command", async () => {
  const modules = await discoverModules(root);
  const tools = collectInstallableTools(modules);
  const nuclei = tools.find((tool) => tool.command === "nuclei");
  assert.ok(nuclei, "nuclei missing from the picker");
  const resolved = resolveInstallStep(nuclei, TERMUX);
  assert.equal(resolved.kind, "step");
  const built = buildInstallCommands(resolved.step, TERMUX);
  assert.deepEqual(built.commands, [
    ["go", "install", "github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest"],
  ]);
});

test("install flow installs, records, skips failures and continues", async () => {
  const oldHome = process.env.CANTA_HOME;
  const home = await mkdtemp(path.join(os.tmpdir(), "cantarella-install-"));
  process.env.CANTA_HOME = home;
  try {
    const modules = fakeInstallModules();
    const installed = new Set();
    const calls = [];
    const runner = async (argv) => {
      calls.push(argv);
      const joined = argv.join(" ");
      if (joined.includes("canta-fake-d")) return 1;
      for (const name of ["canta-fake-a", "canta-fake-b"]) {
        if (joined.includes(name)) installed.add(name);
      }
      return 0;
    };
    const exists = async (command) =>
      installed.has(command) || command === "apt-get" || command === "go";
    const logs = [];
    const summary = await installTools({
      root,
      version: "1.23.0",
      modules,
      commands: ["canta-fake-a", "canta-fake-b", "canta-fake-c", "canta-fake-d", "canta-no-such-tool"],
      platform: LINUX,
      runner,
      exists,
      autoConfirm: true,
      log: (line) => logs.push(line),
    });
    assert.deepEqual(summary.installed.sort(), ["canta-fake-a", "canta-fake-b"]);
    assert.deepEqual(
      summary.failed.map((entry) => entry.command).sort(),
      ["canta-fake-d", "canta-no-such-tool"],
    );
    assert.ok(
      summary.failed.some(
        (entry) => entry.command === "canta-no-such-tool" && /Unknown tool/.test(entry.reason),
      ),
    );
    assert.ok(summary.skipped.some((entry) => entry.command === "canta-fake-c"));
    assert.ok(!summary.skipped.some((entry) => entry.command === "canta-no-such-tool"));
    assert.ok(calls.some((call) => call[0] === "go" && call.join(" ").includes("canta-fake-a")));
    assert.ok(calls.some((call) => call[0] === "sudo" && call.join(" ").includes("canta-fake-b")));
    const recorded = JSON.parse(await readFile(path.join(home, "installed-tools.json"), "utf8"));
    assert.deepEqual(
      recorded.tools.map((entry) => entry.command).sort(),
      ["canta-fake-a", "canta-fake-b"],
    );
    assert.equal(recorded.tools.find((entry) => entry.command === "canta-fake-a").source, "go");
    assert.equal(recorded.tools.find((entry) => entry.command === "canta-fake-b").source, "apt");
    assert.ok(logs.join("\n").includes("canta-fake-a <- Go"));
    assert.ok(logs.join("\n").includes("canta-fake-b <- apt"));
  } finally {
    if (oldHome === undefined) delete process.env.CANTA_HOME;
    else process.env.CANTA_HOME = oldHome;
  }
});

test("update flow updates recorded tools and skips manual ones", async () => {
  const oldHome = process.env.CANTA_HOME;
  const home = await mkdtemp(path.join(os.tmpdir(), "cantarella-update-"));
  process.env.CANTA_HOME = home;
  try {
    const modules = fakeInstallModules();
    const installed = new Set(["canta-fake-a", "canta-fake-b"]);
    const calls = [];
    const runner = async (argv) => {
      calls.push(argv);
      return 0;
    };
    const exists = async (command) =>
      installed.has(command) || command === "apt-get" || command === "go";
    await installTools({
      root,
      version: "1.23.0",
      modules,
      commands: ["canta-fake-a", "canta-fake-b"],
      platform: LINUX,
      runner,
      exists,
      autoConfirm: true,
      log: () => {},
    });
    const updateCalls = [];
    const updateRunner = async (argv) => {
      updateCalls.push(argv);
      return 0;
    };
    const summary = await updateTools({
      root,
      version: "1.23.0",
      modules,
      platform: LINUX,
      runner: updateRunner,
      exists,
      autoConfirm: true,
      log: () => {},
    });
    assert.deepEqual(summary.updated.sort(), ["canta-fake-a", "canta-fake-b"]);
    assert.ok(updateCalls.some((call) => call[0] === "go" && call.join(" ").includes("@latest")));
    assert.ok(
      updateCalls.some((call) => call[0] === "sudo" && call.join(" ").includes("--only-upgrade")),
    );
    const recorded = JSON.parse(await readFile(path.join(home, "installed-tools.json"), "utf8"));
    assert.deepEqual(
      recorded.tools.map((entry) => entry.command).sort(),
      ["canta-fake-a", "canta-fake-b"],
    );
    recorded.tools.push({
      command: "canta-fake-c",
      source: "manual",
      installed_at: new Date().toISOString(),
      version: "1.23.0",
    });
    await writeFile(path.join(home, "installed-tools.json"), JSON.stringify(recorded, null, 2));
    const manualSummary = await updateTools({
      root,
      version: "1.23.0",
      modules,
      platform: LINUX,
      runner: updateRunner,
      exists,
      autoConfirm: true,
      log: () => {},
    });
    assert.deepEqual(manualSummary.updated.sort(), ["canta-fake-a", "canta-fake-b"]);
    assert.equal(manualSummary.skipped.length, 1);
    assert.equal(manualSummary.skipped[0].command, "canta-fake-c");
    assert.match(manualSummary.skipped[0].reason, /Manual install/);
  } finally {
    if (oldHome === undefined) delete process.env.CANTA_HOME;
    else process.env.CANTA_HOME = oldHome;
  }
});

test("update flow with no recorded tools reports nothing to update", async () => {
  const oldHome = process.env.CANTA_HOME;
  const home = await mkdtemp(path.join(os.tmpdir(), "cantarella-update-empty-"));
  process.env.CANTA_HOME = home;
  try {
    const summary = await updateTools({
      root,
      version: "1.23.0",
      modules: fakeInstallModules(),
      platform: LINUX,
      runner: async () => 0,
      exists: async () => false,
      autoConfirm: true,
      log: () => {},
    });
    assert.deepEqual(summary.updated, []);
    assert.deepEqual(summary.failed, []);
  } finally {
    if (oldHome === undefined) delete process.env.CANTA_HOME;
    else process.env.CANTA_HOME = oldHome;
  }
});

test("cli install help mentions the install command", async () => {
  const { execFile } = await import("node:child_process");
  const out = await new Promise((resolve, reject) => {
    execFile(
      "node",
      [path.join(root, "packages/cli/dist/cli.js"), "install", "--help"],
      (error, stdout) => {
        if (error) reject(error);
        else resolve(stdout);
      },
    );
  });
  assert.match(out, /canta install/);
  assert.match(out, /canta pkg/);
  assert.match(out, /--all/);
});

test("command palette includes the install command", async () => {
  const modules = await discoverModules(root);
  const entries = buildPaletteEntries(CATEGORIES, modules);
  const install = entries.find((entry) => entry.kind === "command" && entry.label === "install");
  assert.ok(install);
  assert.equal(install.detail, "Install external tools");
});
