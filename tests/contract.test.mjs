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
