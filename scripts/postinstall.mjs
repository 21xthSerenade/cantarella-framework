// Post install setup for cantarella-framework.
//
// Runs automatically after npm install, including global installs. It
// verifies the Node.js version, creates the default workspace and cache
// directories, and prints next steps. It never installs external tools:
// wrappers keep working with whatever the user already has installed,
// and missing tools are reported by canta doctor.
import { mkdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const REQUIRED_MAJOR = 22;

function fail(message) {
  console.error(`[cantarella] ${message}`);
  process.exit(1);
}

const major = Number(process.versions.node.split(".")[0]);
if (!Number.isInteger(major) || major < REQUIRED_MAJOR) {
  fail(
    `Node.js ${REQUIRED_MAJOR} or newer is required, found ${process.version}. ` +
      `Install a newer Node.js, then install Cantarella again.`,
  );
}

let version = "";
try {
  const pkg = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  version = pkg.version ?? "";
} catch {
  version = "";
}

const workspace = path.join(os.homedir(), ".cantarella");
for (const dir of [workspace, path.join(workspace, "cache"), path.join(workspace, "runs")]) {
  await mkdir(dir, { recursive: true });
}

console.log(`[cantarella] Cantarella Framework${version ? ` ${version}` : ""} is ready.`);
console.log(`[cantarella] Default workspace: ${workspace}`);
console.log("[cantarella] Next steps:");
console.log("[cantarella]   canta           Open the interactive console");
console.log("[cantarella]   canta doctor    Check the local setup");
console.log("[cantarella]   canta help      Show all commands");
