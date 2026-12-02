import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { validateManifest, type ModuleManifest } from "../../module-sdk/dist/index.js";
import { workspaceDir } from "./store.js";

export interface InstalledModule {
  id: string;
  version: string;
  source: string;
  checksum_sha256: string;
  installed_at: string;
  directory: string;
}

async function listFiles(directory: string, base = directory): Promise<string[]> {
  const files: string[] = [];
  for (const entry of (await readdir(directory)).sort()) {
    if (entry === "node_modules" || entry === ".git") continue;
    const full = path.join(directory, entry);
    if ((await stat(full)).isDirectory()) files.push(...(await listFiles(full, base)));
    else files.push(path.relative(base, full));
  }
  return files;
}

export async function checksumDirectory(directory: string): Promise<string> {
  const hash = createHash("sha256");
  for (const file of await listFiles(directory)) {
    hash.update(file);
    hash.update(await readFile(path.join(directory, file)));
  }
  return hash.digest("hex");
}

async function readManifest(directory: string): Promise<ModuleManifest> {
  return validateManifest(JSON.parse(await readFile(path.join(directory, "module.json"), "utf8")));
}

function registryPath(root: string): string {
  return path.join(workspaceDir(root), "installed.json");
}

export async function readInstalled(root: string): Promise<InstalledModule[]> {
  try {
    return JSON.parse(await readFile(registryPath(root), "utf8")) as InstalledModule[];
  } catch {
    return [];
  }
}

export async function installModuleFromFolder(
  root: string,
  sourceDir: string,
  sourceLabel = sourceDir,
): Promise<InstalledModule> {
  const manifest = await readManifest(sourceDir);
  const folder = manifest.id.replaceAll("/", "-");
  const destination = path.join(workspaceDir(root), "modules", folder);
  await mkdir(path.dirname(destination), { recursive: true });
  await rm(destination, { recursive: true, force: true });
  await cp(sourceDir, destination, {
    recursive: true,
    filter: (source) => !source.includes(`${path.sep}node_modules`) && !source.includes(`${path.sep}.git`),
  });
  const record: InstalledModule = {
    id: manifest.id,
    version: manifest.version,
    source: sourceLabel,
    checksum_sha256: await checksumDirectory(destination),
    installed_at: new Date().toISOString(),
    directory: destination,
  };
  const installed = (await readInstalled(root)).filter((item) => item.id !== record.id);
  installed.push(record);
  await mkdir(workspaceDir(root), { recursive: true });
  await writeFile(registryPath(root), `${JSON.stringify(installed, null, 2)}\n`, "utf8");
  return record;
}

function run(command: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve(stdout) : reject(new Error(`${command} failed: ${stderr.trim()}`)),
    );
  });
}

export async function installModuleFromNpm(root: string, packageName: string): Promise<InstalledModule> {
  const temp = await mkdtemp(path.join(os.tmpdir(), "cantarella-npm-"));
  try {
    const output = await run("npm", ["pack", packageName, "--silent"], temp);
    const tarball = output.trim().split("\n").pop() ?? "";
    await run("tar", ["-xzf", path.join(temp, tarball)], temp);
    const packageDir = path.join(temp, "package");
    for (const candidate of [packageDir, path.join(packageDir, "cantarella")]) {
      try {
        await readManifest(candidate);
        return await installModuleFromFolder(root, candidate, `npm:${packageName}`);
      } catch {
        // Try the next candidate layout.
      }
    }
    throw new Error(`Package ${packageName} does not contain a Cantarella module.json.`);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

export async function verifyInstalled(
  root: string,
  id?: string,
): Promise<Array<{ id: string; ok: boolean; checksum_sha256: string }>> {
  const installed = (await readInstalled(root)).filter((item) => !id || item.id === id);
  const results = [];
  for (const item of installed) {
    const checksum = await checksumDirectory(item.directory);
    results.push({ id: item.id, ok: checksum === item.checksum_sha256, checksum_sha256: checksum });
  }
  return results;
}
