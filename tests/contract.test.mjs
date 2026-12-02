import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { discoverModules, findModule, runModule } from "../packages/core/dist/index.js";
import { validateManifest } from "../packages/module-sdk/dist/index.js";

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
  } finally {
    server.close();
  }
});
