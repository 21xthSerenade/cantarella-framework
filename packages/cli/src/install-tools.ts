import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createWriteStream } from "node:fs";
import { chmod, copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { pipeline } from "node:stream/promises";
import {
  validateToolInstall,
  type InstallPlatformStep,
  type InstallStep,
  type ToolInstallRecipe,
  type UnavailableStep,
} from "../../module-sdk/dist/index.js";
import { workspaceDir, type LoadedModule } from "../../core/dist/index.js";
import { checkToolCommands, countExternalTools } from "./doctor.js";
import { chooseFromMenu, type MenuItem } from "./menu.js";
import { refreshUiCache } from "./uicache.js";
import { wrapText } from "./ui.js";

// Tool install manager: installs the external tools wrapper modules
// need, from the structured install recipes in the module manifests.
// One engine behind both entry points: the `canta install` command
// and the Install tools menu item. Native modules ship with the
// framework and need nothing installed.

// ---------------------------------------------------------------------------
// Platform detection
// ---------------------------------------------------------------------------

export type PlatformOs = "linux" | "macos" | "termux" | "windows";
export type PlatformKey = "linux" | "macos" | "termux" | "wsl";

export interface PlatformInfo {
  os: PlatformOs;
  // The recipe key installs use. Windows is WSL only: installs run
  // inside WSL exactly like Linux, so the key is "wsl" there.
  key: PlatformKey;
  wsl: boolean;
  distro: string | null;
  arch: string;
}

export interface DetectPlatformInput {
  platform?: string;
  env?: NodeJS.ProcessEnv;
  osRelease?: string | null;
  procVersion?: string | null;
}

function parseOsRelease(text: string | null | undefined): string | null {
  if (!text) return null;
  for (const line of text.split("\n")) {
    const match = line.match(/^ID=(.+)$/);
    if (match) return match[1].replace(/^"|"$/g, "").trim() || null;
  }
  return null;
}

export function detectPlatform(input: DetectPlatformInput = {}): PlatformInfo {
  const platform = input.platform ?? process.platform;
  const env = input.env ?? process.env;
  const arch = process.arch;
  const prefix = env.PREFIX ?? "";
  const isTermux =
    env.TERMUX_VERSION !== undefined || prefix.startsWith("/data/data/com.termux");
  if (isTermux) {
    return { os: "termux", key: "termux", wsl: false, distro: null, arch };
  }
  if (platform === "darwin") {
    return { os: "macos", key: "macos", wsl: false, distro: null, arch };
  }
  if (platform === "win32") {
    return { os: "windows", key: "wsl", wsl: false, distro: null, arch };
  }
  const procVersion = input.procVersion ?? readProcVersion();
  const wsl =
    (procVersion ?? "").toLowerCase().includes("microsoft") ||
    env.WSL_DISTRO_NAME !== undefined;
  return {
    os: "linux",
    key: wsl ? "wsl" : "linux",
    wsl,
    distro: parseOsRelease(input.osRelease ?? readOsRelease()),
    arch,
  };
}

function readOsRelease(): string | null {
  try {
    return readFileSyncText("/etc/os-release");
  } catch {
    return null;
  }
}

function readProcVersion(): string | null {
  try {
    return readFileSyncText("/proc/version");
  } catch {
    return null;
  }
}

// Sync file reads are used only by platform detection, which runs
// once per install command. The async paths below use the promise API.
function readFileSyncText(file: string): string {
  return readFileSync(file, "utf8");
}

// The architecture token a release asset uses. Projects disagree:
// GoReleaser defaults to x86_64 and arm64, some use amd64 and arm64,
// gitleaks uses x64 and arm64. A recipe may override the mapping
// with arch_map; this is only the default.
export function defaultArchToken(arch: string): string {
  if (arch === "x64") return "x86_64";
  if (arch === "arm64") return "arm64";
  return arch;
}

export function archToken(step: InstallStep, arch: string): string {
  return step.arch_map?.[arch] ?? defaultArchToken(arch);
}

// ---------------------------------------------------------------------------
// Tool collection and recipe resolution
// ---------------------------------------------------------------------------

export interface InstallableTool {
  name: string;
  command: string;
  moduleIds: string[];
  categories: string[];
  recipe: ToolInstallRecipe | null;
  installHint: string | null;
}

// Every external tool across all installed modules, deduplicated by
// command. Built-in modules and third-party modules under
// lab/third-party are both read, so nothing installed is missed.
export function collectInstallableTools(
  modules: Pick<LoadedModule, "manifest">[],
): InstallableTool[] {
  const byCommand = new Map<string, InstallableTool>();
  for (const { manifest } of modules) {
    for (const tool of manifest.external_tools ?? []) {
      const existing = byCommand.get(tool.command);
      if (existing) {
        if (!existing.moduleIds.includes(manifest.id)) existing.moduleIds.push(manifest.id);
        if (!existing.categories.includes(manifest.category)) {
          existing.categories.push(manifest.category);
        }
        continue;
      }
      let recipe: ToolInstallRecipe | null = null;
      if (tool.install !== undefined) {
        try {
          recipe = validateToolInstall(tool.install);
        } catch {
          recipe = null;
        }
      }
      byCommand.set(tool.command, {
        name: tool.name,
        command: tool.command,
        moduleIds: [manifest.id],
        categories: [manifest.category],
        recipe,
        installHint: tool.install_hint ?? null,
      });
    }
  }
  return [...byCommand.values()].sort((a, b) => a.command.localeCompare(b.command));
}

export type StepResolution =
  | { kind: "step"; step: InstallStep }
  | { kind: "unavailable"; reason: string }
  | { kind: "manual"; note: string; url?: string }
  | { kind: "none"; hint: string | null };

export function resolveInstallStep(
  tool: InstallableTool,
  platform: PlatformInfo,
): StepResolution {
  if (tool.recipe === null) {
    return { kind: "none", hint: tool.installHint };
  }
  const entry: InstallPlatformStep | undefined = tool.recipe[platform.key];
  if (entry === undefined) {
    return { kind: "none", hint: tool.installHint };
  }
  if (isUnavailableStep(entry)) {
    return { kind: "unavailable", reason: entry.reason };
  }
  if (entry.source === "manual") {
    return { kind: "manual", note: entry.note ?? "", url: entry.url };
  }
  return { kind: "step", step: entry };
}

function isUnavailableStep(step: InstallPlatformStep): step is UnavailableStep {
  return (step as UnavailableStep).available === false;
}

// Display name for a source, shown in the picker and the plan so the
// user sees exactly where a tool comes from.
export function sourceLabel(source: string): string {
  switch (source) {
    case "apt":
      return "apt";
    case "brew":
      return "Homebrew";
    case "pkg":
      return "pkg (Termux)";
    case "go":
      return "Go";
    case "pipx":
      return "pipx";
    case "gem":
      return "RubyGems";
    case "npm":
      return "npm";
    case "cargo":
      return "Cargo";
    case "github":
      return "GitHub release";
    case "manual":
      return "Manual";
    default:
      return source;
  }
}

export function stepSummary(step: InstallStep): string {
  switch (step.source) {
    case "apt":
    case "brew":
    case "pkg":
    case "pipx":
    case "gem":
    case "npm":
    case "cargo":
      return `${sourceLabel(step.source)} package ${step.package ?? ""}`;
    case "go":
      return `Go module ${step.module ?? ""}`;
    case "github":
      return `GitHub release ${step.repo ?? ""}`;
    case "manual":
      return "Manual install";
    default:
      return sourceLabel(step.source);
  }
}

// ---------------------------------------------------------------------------
// Command building (pure: no processes are started here)
// ---------------------------------------------------------------------------

export interface PlannedCommands {
  commands: string[][];
  needsSudo: boolean;
  // Command that installs the prerequisite for this source, when the
  // prerequisite binary is missing. Null when no prerequisite is
  // needed, or when the prerequisite cannot be installed
  // automatically (Cargo needs rustup, which is a script download
  // and is never run blindly).
  prerequisite: string[][] | null;
  prerequisiteMissing?: string;
}

const PREREQUISITE_INSTALL: Record<string, Partial<Record<PlatformKey, string[][]>>> = {
  go: {
    linux: [["sudo", "apt-get", "install", "-y", "golang-go"]],
    macos: [["brew", "install", "go"]],
    termux: [["pkg", "install", "-y", "golang"]],
    wsl: [["sudo", "apt-get", "install", "-y", "golang-go"]],
  },
  pipx: {
    linux: [["sudo", "apt-get", "install", "-y", "pipx"]],
    macos: [["brew", "install", "pipx"]],
    termux: [["pip", "install", "pipx"]],
    wsl: [["sudo", "apt-get", "install", "-y", "pipx"]],
  },
};

const PREREQUISITE_BINARY: Record<string, string> = {
  go: "go",
  pipx: "pipx",
  cargo: "cargo",
};

const PREREQUISITE_GUIDANCE: Record<string, string> = {
  cargo:
    "Install Rust from rustup.rs first, then run canta install again. The Rust installer is a script download and is never run automatically.",
};

// A Go module path must not already carry a version: the builder adds
// @latest itself. Some manifests shipped with @latest in the module
// field (v1.23.0), and third party modules can make the same mistake,
// so strip it defensively instead of building "module@latest@latest".
export function stripGoModuleVersion(module: string): string {
  return module.endsWith("@latest") ? module.slice(0, -"@latest".length) : module;
}

// Build the exact commands that install one tool with one step.
// Nothing runs here; the caller shows these to the user first.
export function buildInstallCommands(step: InstallStep, platform: PlatformInfo): PlannedCommands {
  switch (step.source) {
    case "apt":
      return {
        commands: [["sudo", "apt-get", "install", "-y", step.package ?? ""]],
        needsSudo: true,
        prerequisite: null,
      };
    case "brew":
      return {
        commands: [["brew", "install", step.package ?? ""]],
        needsSudo: false,
        prerequisite: null,
      };
    case "pkg":
      return {
        commands: [["pkg", "install", "-y", step.package ?? ""]],
        needsSudo: false,
        prerequisite: null,
      };
    case "go":
      return {
        commands: [["go", "install", `${stripGoModuleVersion(step.module ?? "")}@latest`]],
        needsSudo: false,
        prerequisite: PREREQUISITE_INSTALL.go[platform.key] ?? null,
      };
    case "pipx":
      return {
        commands: [["pipx", "install", step.package ?? ""]],
        needsSudo: false,
        prerequisite: PREREQUISITE_INSTALL.pipx[platform.key] ?? null,
      };
    case "gem":
      return {
        commands: [["gem", "install", step.package ?? ""]],
        needsSudo: false,
        prerequisite: null,
      };
    case "npm":
      return {
        commands: [["npm", "install", "-g", step.package ?? ""]],
        needsSudo: false,
        prerequisite: null,
      };
    case "cargo":
      return {
        commands: [["cargo", "install", step.package ?? ""]],
        needsSudo: false,
        prerequisite: null,
        prerequisiteMissing: PREREQUISITE_GUIDANCE.cargo,
      };
    case "github":
      return { commands: [], needsSudo: false, prerequisite: null };
    case "manual":
      return { commands: [], needsSudo: false, prerequisite: null };
    default:
      return { commands: [], needsSudo: false, prerequisite: null };
  }
}

// Build the commands that update one already installed tool.
export function buildUpdateCommands(
  record: InstalledToolRecord,
  platform: PlatformInfo,
): string[][] {
  switch (record.source) {
    case "apt":
      return [["sudo", "apt-get", "install", "-y", "--only-upgrade", record.package ?? ""]];
    case "brew":
      return [["brew", "upgrade", record.package ?? ""]];
    case "pkg":
      return [["pkg", "install", "-y", record.package ?? ""]];
    case "go":
      return [["go", "install", `${stripGoModuleVersion(record.module ?? "")}@latest`]];
    case "pipx":
      return [["pipx", "upgrade", record.package ?? ""]];
    case "gem":
      return [["gem", "update", record.package ?? ""]];
    case "npm":
      return [["npm", "update", "-g", record.package ?? ""]];
    case "cargo":
      return [["cargo", "install", record.package ?? ""]];
    case "github":
      return [];
    case "manual":
      return [];
    default:
      return [];
  }
}

export function prerequisiteBinaryFor(source: string): string | null {
  return PREREQUISITE_BINARY[source] ?? null;
}

export function prerequisiteGuidanceFor(source: string): string | null {
  return PREREQUISITE_GUIDANCE[source] ?? null;
}

// ---------------------------------------------------------------------------
// Running commands
// ---------------------------------------------------------------------------

export type CommandRunner = (argv: string[]) => Promise<number>;

export function spawnRunner(argv: string[]): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(argv[0], argv.slice(1), { stdio: "inherit" });
    child.on("error", () => resolve(1));
    child.on("close", (code) => resolve(code ?? 1));
  });
}

// True when a binary answers on PATH. Any exit code counts: a
// missing binary fails to spawn, which is the only thing checked.
export function binaryOnPath(command: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(command, ["--version"], { stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("close", () => resolve(true));
  });
}

async function askConfirm(question: string): Promise<boolean> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await new Promise<string>((resolve) => {
      rl.question(`${question} [y/N] `, (value) => resolve(value));
    });
    const clean = answer.trim().toLowerCase();
    return clean === "y" || clean === "yes";
  } finally {
    rl.close();
  }
}

async function waitForEnter(prompt: string): Promise<void> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    await new Promise<void>((resolve) => {
      rl.question(`${prompt} `, () => resolve());
    });
  } finally {
    rl.close();
  }
}

// Directory for binaries installed from GitHub releases. The user
// adds it to PATH once; the summary says so when it is missing.
export function toolBinDir(): string {
  return path.join(os.homedir(), ".cantarella", "bin");
}

function binDirForSource(source: string): string | null {
  switch (source) {
    case "go":
      return path.join(os.homedir(), "go", "bin");
    case "cargo":
      return path.join(os.homedir(), ".cargo", "bin");
    case "pipx":
      return path.join(os.homedir(), ".local", "bin");
    case "github":
      return toolBinDir();
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// GitHub releases
// ---------------------------------------------------------------------------

export interface GithubAsset {
  name: string;
  url: string;
}

export interface GithubRelease {
  version: string;
  tag: string;
  assets: GithubAsset[];
}

export async function fetchLatestRelease(
  repo: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GithubRelease> {
  const response = await fetchImpl(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "cantarella-framework" },
  });
  if (!response.ok) {
    throw new Error(`GitHub API returned HTTP ${response.status} for ${repo}.`);
  }
  const data = (await response.json()) as {
    tag_name?: string;
    assets?: { name?: string; browser_download_url?: string }[];
  };
  const tag = data.tag_name ?? "";
  return {
    version: tag.replace(/^v/, ""),
    tag,
    assets: (data.assets ?? []).map((asset) => ({
      name: asset.name ?? "",
      url: asset.browser_download_url ?? "",
    })),
  };
}

export function resolveAssetName(
  step: InstallStep,
  release: GithubRelease,
  arch: string,
): string | null {
  if (!step.asset) return null;
  const name = step.asset
    .replaceAll("{version}", release.version)
    .replaceAll("{arch}", archToken(step, arch));
  return release.assets.some((asset) => asset.name === name) ? name : null;
}

function resolveTemplate(template: string, release: GithubRelease, arch: string): string {
  return template.replaceAll("{version}", release.version).replaceAll("{arch}", arch);
}

async function downloadFile(url: string, dest: string, fetchImpl: typeof fetch): Promise<void> {
  const response = await fetchImpl(url, {
    headers: { "User-Agent": "cantarella-framework" },
  });
  if (!response.ok || response.body === null) {
    throw new Error(`Download failed with HTTP ${response.status} for ${url}.`);
  }
  await pipeline(response.body, createWriteStream(dest));
}

async function sha256File(file: string): Promise<string> {
  const hash = createHash("sha256");
  const data = await readFile(file);
  hash.update(data);
  return hash.digest("hex");
}

// Verify a downloaded file against a checksum file published in the
// same release. Returns false with a reason when the file is missing
// or has no entry for the asset, so the caller refuses the install
// instead of installing an unverified binary.
async function verifyChecksum(
  checksumUrl: string,
  assetName: string,
  file: string,
  fetchImpl: typeof fetch,
): Promise<{ ok: boolean; reason?: string }> {
  let text: string;
  try {
    const response = await fetchImpl(checksumUrl, {
      headers: { "User-Agent": "cantarella-framework" },
    });
    if (!response.ok) return { ok: false, reason: `Checksum file not found at ${checksumUrl}.` };
    text = await response.text();
  } catch (error) {
    return { ok: false, reason: `Could not download the checksum file: ${error instanceof Error ? error.message : String(error)}.` };
  }
  for (const line of text.split("\n")) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 2) continue;
    const name = parts[parts.length - 1].replace(/^\*/, "");
    if (name === assetName || name.endsWith(`/${assetName}`)) {
      const actual = await sha256File(file);
      if (parts[0].toLowerCase() === actual) return { ok: true };
      return { ok: false, reason: `Checksum mismatch for ${assetName}.` };
    }
  }
  return { ok: false, reason: `No checksum entry for ${assetName}.` };
}

export interface GithubInstallResult {
  ok: boolean;
  detail: string;
}

// Download the latest release asset for a github step, verify its
// checksum when the project publishes one, and place the binary in
// the tool bin directory. Never installs a binary whose checksum
// was expected but did not verify.
export async function installGithubBinary(options: {
  command: string;
  step: InstallStep;
  platform: PlatformInfo;
  fetchImpl?: typeof fetch;
  runner?: CommandRunner;
  log?: (line: string) => void;
}): Promise<GithubInstallResult> {
  const { command, step, platform } = options;
  const fetchImpl = options.fetchImpl ?? fetch;
  const runner = options.runner ?? spawnRunner;
  const log = options.log ?? (() => {});
  if (!step.repo) return { ok: false, detail: "No GitHub repository in the recipe." };
  let release: GithubRelease;
  try {
    release = await fetchLatestRelease(step.repo, fetchImpl);
  } catch (error) {
    return {
      ok: false,
      detail: `Could not read the latest release of ${step.repo}: ${error instanceof Error ? error.message : String(error)}.`,
    };
  }
  const assetName = resolveAssetName(step, release, platform.arch);
  if (assetName === null) {
    return {
      ok: false,
      detail: `No matching asset in the latest release of ${step.repo}. See the releases page for ${step.repo}.`,
    };
  }
  const asset = release.assets.find((entry) => entry.name === assetName);
  if (!asset) return { ok: false, detail: `Asset ${assetName} is missing from the release.` };
  const workDir = await mkdtempDir("cantarella-gh-");
  try {
    const downloaded = path.join(workDir, assetName);
    log(`Downloading ${assetName}...`);
    await downloadFile(asset.url, downloaded, fetchImpl);
    if (step.checksum) {
      const checksumName = resolveTemplate(step.checksum, release, platform.arch);
      const checksumAsset = release.assets.find((entry) => entry.name === checksumName);
      if (!checksumAsset) {
        return { ok: false, detail: `Checksum file ${checksumName} is missing from the release; refusing to install without verification.` };
      }
      const checked = await verifyChecksum(checksumAsset.url, assetName, downloaded, fetchImpl);
      if (!checked.ok) {
        return { ok: false, detail: checked.reason ?? "Checksum verification failed." };
      }
      log("Checksum verified.");
    } else {
      log("No checksum published for this release; install continues on your confirmation.");
    }
    const binDir = toolBinDir();
    await mkdir(binDir, { recursive: true });
    let binaryPath = downloaded;
    if (assetName.endsWith(".tar.gz") || assetName.endsWith(".tgz")) {
      const code = await runner(["tar", "-xzf", downloaded, "-C", workDir]);
      if (code !== 0) return { ok: false, detail: "Could not extract the release archive." };
      const found = await findBinaryInDir(workDir, command, step, release, platform.arch);
      if (!found) {
        return { ok: false, detail: `Could not find the ${command} binary inside the release archive.` };
      }
      binaryPath = found;
    } else if (assetName.endsWith(".zip")) {
      const code = await runner(["unzip", "-o", downloaded, "-d", workDir]);
      if (code !== 0) return { ok: false, detail: "Could not extract the release archive." };
      const found = await findBinaryInDir(workDir, command, step, release, platform.arch);
      if (!found) {
        return { ok: false, detail: `Could not find the ${command} binary inside the release archive.` };
      }
      binaryPath = found;
    }
    const dest = path.join(binDir, command);
    await copyFile(binaryPath, dest);
    await chmod(dest, 0o755);
    return { ok: true, detail: `Installed ${command} to ${dest}.` };
  } catch (error) {
    return {
      ok: false,
      detail: `GitHub install failed: ${error instanceof Error ? error.message : String(error)}.`,
    };
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

async function mkdtempDir(prefix: string): Promise<string> {
  const { mkdtemp } = await import("node:fs/promises");
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

async function findBinaryInDir(
  dir: string,
  command: string,
  step: InstallStep,
  release: GithubRelease,
  arch: string,
): Promise<string | null> {
  if (step.bin_path) {
    const wanted = path.join(dir, resolveTemplate(step.bin_path, release, arch));
    try {
      await readFile(wanted);
      return wanted;
    } catch {
      return null;
    }
  }
  const top = path.join(dir, command);
  try {
    await readFile(top);
    return top;
  } catch {
    // Fall through to a single executable file search.
  }
  const entries = await readdir(dir, { withFileTypes: true });
  const candidates: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (entry.name === command) return path.join(dir, entry.name);
    candidates.push(entry.name);
  }
  if (candidates.length === 1) return path.join(dir, candidates[0]);
  return null;
}

// ---------------------------------------------------------------------------
// Installed tools record
// ---------------------------------------------------------------------------

export interface InstalledToolRecord {
  command: string;
  source: string;
  package?: string;
  module?: string;
  repo?: string;
  asset?: string;
  bin_path?: string;
  checksum?: string;
  arch_map?: Record<string, string>;
  installed_at: string;
  platform: string;
  verified: boolean;
}

export function installedToolsPath(root: string): string {
  return path.join(workspaceDir(root), "installed-tools.json");
}

export async function readInstalledTools(root: string): Promise<InstalledToolRecord[]> {
  try {
    const raw = await readFile(installedToolsPath(root), "utf8");
    const parsed = JSON.parse(raw) as { tools?: InstalledToolRecord[] };
    if (!Array.isArray(parsed.tools)) return [];
    return parsed.tools.filter((tool) => typeof tool?.command === "string");
  } catch {
    return [];
  }
}

export async function recordInstalledTool(
  root: string,
  record: InstalledToolRecord,
): Promise<void> {
  const file = installedToolsPath(root);
  await mkdir(path.dirname(file), { recursive: true });
  const existing = await readInstalledTools(root);
  const next = existing.filter((tool) => tool.command !== record.command);
  next.push(record);
  next.sort((a, b) => a.command.localeCompare(b.command));
  const tmp = `${file}.tmp-${process.pid}`;
  await writeFile(tmp, `${JSON.stringify({ tools: next }, null, 2)}\n`, "utf8");
  await rename(tmp, file);
}

// ---------------------------------------------------------------------------
// Install orchestration
// ---------------------------------------------------------------------------

export interface InstallPlanItem {
  tool: InstallableTool;
  step: InstallStep;
  planned: PlannedCommands;
  githubRelease?: GithubRelease;
  githubAsset?: string;
}

export interface InstallSummary {
  installed: string[];
  alreadyReady: string[];
  skipped: { command: string; reason: string }[];
  failed: { command: string; reason: string }[];
  pathHints: string[];
}

export interface InstallOptions {
  root: string;
  version: string;
  modules: LoadedModule[];
  commands: string[];
  platform: PlatformInfo;
  autoConfirm?: boolean;
  runner?: CommandRunner;
  exists?: (command: string) => Promise<boolean>;
  fetchImpl?: typeof fetch;
  confirm?: (message: string) => Promise<boolean>;
  log?: (line: string) => void;
}

function formatCommands(commands: string[][]): string {
  return commands.map((argv) => `  $ ${argv.join(" ")}`).join("\n");
}

function pathHintFor(source: string, command: string): string {
  const dir = binDirForSource(source);
  if (dir) {
    return `${command} was installed to ${dir}, which is not on PATH. Add it with: export PATH="${dir}:$PATH"`;
  }
  return `${command} was installed but is not found on PATH. Check where ${sourceLabel(source)} puts its binaries and add that directory to PATH.`;
}

async function runPlanned(
  planned: PlannedCommands,
  runner: CommandRunner,
): Promise<number> {
  for (const argv of planned.commands) {
    const code = await runner(argv);
    if (code !== 0) return code;
  }
  return 0;
}

// Install a list of tool commands. Shows the exact plan first and
// asks for confirmation, never sudo silently, skips on failure and
// continues with the rest, then refreshes the doctor counts so the
// header shows the new ready total.
export async function installTools(options: InstallOptions): Promise<InstallSummary> {
  const runner = options.runner ?? spawnRunner;
  const exists = options.exists ?? binaryOnPath;
  const fetchImpl = options.fetchImpl ?? fetch;
  const confirm = options.confirm ?? askConfirm;
  const log = options.log ?? ((line: string) => console.log(line));
  const summary: InstallSummary = {
    installed: [],
    alreadyReady: [],
    skipped: [],
    failed: [],
    pathHints: [],
  };
  const tools = collectInstallableTools(options.modules);
  const byCommand = new Map(tools.map((tool) => [tool.command, tool]));
  const wanted: InstallableTool[] = [];
  for (const command of options.commands) {
    const tool = byCommand.get(command);
    if (!tool) {
      summary.failed.push({ command, reason: "Unknown tool. Run canta install to see the full list." });
      continue;
    }
    wanted.push(tool);
  }
  if (wanted.length === 0) return summary;

  const checked = await checkToolCommands(
    wanted.map((tool) => ({ name: tool.name, command: tool.command })),
  );
  const readyByCommand = new Map(checked.map((tool) => [tool.command, tool.ready]));
  const toInstall: InstallableTool[] = [];
  for (const tool of wanted) {
    if (readyByCommand.get(tool.command)) {
      summary.alreadyReady.push(tool.command);
    } else {
      toInstall.push(tool);
    }
  }
  if (toInstall.length === 0) return summary;

  const plan: InstallPlanItem[] = [];
  let aptPlanned = false;
  for (const tool of toInstall) {
    const resolved = resolveInstallStep(tool, options.platform);
    if (resolved.kind === "unavailable") {
      summary.skipped.push({ command: tool.command, reason: resolved.reason });
      continue;
    }
    if (resolved.kind === "manual") {
      summary.skipped.push({
        command: tool.command,
        reason: `Manual install: ${resolved.note}${resolved.url ? ` See ${resolved.url}.` : ""}`,
      });
      continue;
    }
    if (resolved.kind === "none") {
      summary.skipped.push({
        command: tool.command,
        reason: resolved.hint ?? "No install recipe for this platform.",
      });
      continue;
    }
    const planned = buildInstallCommands(resolved.step, options.platform);
    if (resolved.step.source === "apt") aptPlanned = true;
    const item: InstallPlanItem = { tool, step: resolved.step, planned };
    if (resolved.step.source === "github") {
      try {
        const release = await fetchLatestRelease(resolved.step.repo ?? "", fetchImpl);
        const asset = resolveAssetName(resolved.step, release, options.platform.arch);
        if (asset === null) {
          summary.failed.push({
            command: tool.command,
            reason: `No matching asset in the latest release of ${resolved.step.repo}.`,
          });
          continue;
        }
        item.githubRelease = release;
        item.githubAsset = asset;
      } catch (error) {
        summary.failed.push({
          command: tool.command,
          reason: `Could not read the latest release of ${resolved.step.repo}: ${error instanceof Error ? error.message : String(error)}.`,
        });
        continue;
      }
    }
    plan.push(item);
  }
  if (plan.length === 0) return summary;

  log("Install plan:");
  if (aptPlanned) log("  $ sudo apt-get update (once)");
  for (const item of plan) {
    log(`  ${item.tool.command} <- ${stepSummary(item.step)}`);
    if (item.planned.prerequisite) {
      log(`    prerequisite:\n${formatCommands(item.planned.prerequisite)}`);
    }
    if (item.planned.commands.length > 0) {
      log(formatCommands(item.planned.commands));
    }
    if (item.step.source === "github" && item.githubAsset) {
      log(`    download ${item.githubAsset} -> ${path.join(toolBinDir(), item.tool.command)}`);
      log(
        item.step.checksum
          ? `    checksum: verified against ${item.step.checksum}`
          : "    checksum: none published for this release",
      );
    }
    if (item.step.note) log(`    note: ${item.step.note}`);
    if (item.tool.recipe?.warning) log(`    warning: ${item.tool.recipe.warning}`);
  }
  if (!options.autoConfirm) {
    const ok = await confirm(`Install ${plan.length} tool${plan.length === 1 ? "" : "s"}?`);
    if (!ok) {
      for (const item of plan) {
        summary.skipped.push({ command: item.tool.command, reason: "Cancelled by user." });
      }
      return summary;
    }
  }

  let aptUpdated = false;
  for (const item of plan) {
    const { tool, step, planned } = item;
    // Prerequisite first: go and pipx are installed from the system
    // packages when missing. Cargo is never bootstrapped
    // automatically, because its installer is a script download.
    const prereqBinary = prerequisiteBinaryFor(step.source);
    if (prereqBinary) {
      const hasPrereq = await exists(prereqBinary);
      if (!hasPrereq) {
        if (planned.prerequisite) {
          log(`Installing prerequisite ${prereqBinary} for ${tool.command}...`);
          const code = await runPlanned({ ...planned, commands: planned.prerequisite }, runner);
          if (code !== 0) {
            summary.failed.push({ command: tool.command, reason: `Could not install prerequisite ${prereqBinary}.` });
            continue;
          }
        } else {
          const guidance = prerequisiteGuidanceFor(step.source);
          summary.failed.push({
            command: tool.command,
            reason: guidance ?? `Prerequisite ${prereqBinary} is missing.`,
          });
          continue;
        }
      }
    }
    if (step.source === "apt") {
      const hasApt = await exists("apt-get");
      if (!hasApt) {
        summary.failed.push({
          command: tool.command,
          reason: `apt-get not found. Install ${step.package ?? tool.command} with your distribution package manager.`,
        });
        continue;
      }
      if (!aptUpdated) {
        await runner(["sudo", "apt-get", "update"]);
        aptUpdated = true;
      }
    }
    let code = 0;
    if (step.source === "github") {
      const result = await installGithubBinary({
        command: tool.command,
        step,
        platform: options.platform,
        fetchImpl,
        runner,
        log,
      });
      if (!result.ok) {
        summary.failed.push({ command: tool.command, reason: result.detail });
        continue;
      }
    } else {
      code = await runPlanned(planned, runner);
      if (code !== 0 && step.fallback) {
        log(`${tool.command}: first install failed, trying the fallback...`);
        const fallbackPlanned = buildInstallCommands(step.fallback, options.platform);
        code = await runPlanned(fallbackPlanned, runner);
      }
      if (code !== 0) {
        summary.failed.push({ command: tool.command, reason: `Install command exited with code ${code}.` });
        continue;
      }
    }
    const verified = await exists(tool.command);
    const record: InstalledToolRecord = {
      command: tool.command,
      source: step.source,
      package: step.package,
      module: step.module,
      repo: step.repo,
      asset: step.asset,
      bin_path: step.bin_path,
      checksum: step.checksum,
      arch_map: step.arch_map,
      installed_at: new Date().toISOString(),
      platform: options.platform.key,
      verified,
    };
    await recordInstalledTool(options.root, record);
    summary.installed.push(tool.command);
    if (!verified) {
      summary.pathHints.push(pathHintFor(step.source, tool.command));
    }
  }

  const counts = await countExternalTools(options.modules);
  await refreshUiCache(options.root, options.version, options.modules, {
    tools: counts,
    tools_checked_at: new Date().toISOString(),
  });
  log(`[i] UI cache refreshed: ${counts.ready}/${counts.total} external tools ready.`);
  return summary;
}

// ---------------------------------------------------------------------------
// Update orchestration
// ---------------------------------------------------------------------------

export interface UpdateOptions {
  root: string;
  version: string;
  modules: LoadedModule[];
  platform: PlatformInfo;
  all: boolean;
  autoConfirm?: boolean;
  runner?: CommandRunner;
  exists?: (command: string) => Promise<boolean>;
  fetchImpl?: typeof fetch;
  confirm?: (message: string) => Promise<boolean>;
  log?: (line: string) => void;
}

export interface UpdateSummary {
  updated: string[];
  skipped: { command: string; reason: string }[];
  failed: { command: string; reason: string }[];
}

// Update the tools canta installed. With --all, every tool detected
// on PATH that has a recipe is updated too. Tools that cannot be
// updated automatically are listed as skipped, never faked.
export async function updateTools(options: UpdateOptions): Promise<UpdateSummary> {
  const runner = options.runner ?? spawnRunner;
  const confirm = options.confirm ?? askConfirm;
  const log = options.log ?? ((line: string) => console.log(line));
  const summary: UpdateSummary = { updated: [], skipped: [], failed: [] };
  const recorded = await readInstalledTools(options.root);
  const tools = collectInstallableTools(options.modules);
  const byCommand = new Map(tools.map((tool) => [tool.command, tool]));
  const candidates = new Map<string, InstalledToolRecord>();
  for (const record of recorded) candidates.set(record.command, record);
  if (options.all) {
    const checked = await checkToolCommands(
      tools.map((tool) => ({ name: tool.name, command: tool.command })),
    );
    for (const found of checked) {
      if (!found.ready || candidates.has(found.command)) continue;
      const tool = byCommand.get(found.command);
      if (!tool) continue;
      const resolved = resolveInstallStep(tool, options.platform);
      if (resolved.kind !== "step") continue;
      candidates.set(found.command, {
        command: found.command,
        source: resolved.step.source,
        package: resolved.step.package,
        module: resolved.step.module,
        repo: resolved.step.repo,
        asset: resolved.step.asset,
        bin_path: resolved.step.bin_path,
        checksum: resolved.step.checksum,
        arch_map: resolved.step.arch_map,
        installed_at: new Date().toISOString(),
        platform: options.platform.key,
        verified: true,
      });
    }
  }
  if (candidates.size === 0) {
    log("No tools installed by canta yet. Run canta install first.");
    return summary;
  }
  const plan: { record: InstalledToolRecord; commands: string[][]; githubStep?: InstallStep }[] = [];
  let aptPlanned = false;
  for (const record of candidates.values()) {
    if (record.source === "manual") {
      summary.skipped.push({ command: record.command, reason: "Manual install; update it by hand." });
      continue;
    }
    if (record.source === "github") {
      const tool = byCommand.get(record.command);
      const resolved = tool ? resolveInstallStep(tool, options.platform) : { kind: "none" as const, hint: null };
      if (resolved.kind !== "step" || resolved.step.source !== "github") {
        summary.skipped.push({ command: record.command, reason: "No GitHub recipe for this tool." });
        continue;
      }
      plan.push({ record, commands: [], githubStep: resolved.step });
      continue;
    }
    const commands = buildUpdateCommands(record, options.platform);
    if (commands.length === 0) {
      summary.skipped.push({ command: record.command, reason: "No automatic update for this source." });
      continue;
    }
    if (record.source === "apt") aptPlanned = true;
    plan.push({ record, commands });
  }
  if (plan.length === 0) return summary;
  log("Update plan:");
  if (aptPlanned) log("  $ sudo apt-get update (once)");
  for (const item of plan) {
    if (item.githubStep) {
      log(`  ${item.record.command} <- GitHub release ${item.githubStep.repo ?? ""} (latest)`);
    } else {
      log(`  ${item.record.command} <- ${sourceLabel(item.record.source)}`);
      log(formatCommands(item.commands));
    }
  }
  if (!options.autoConfirm) {
    const ok = await confirm(`Update ${plan.length} tool${plan.length === 1 ? "" : "s"}?`);
    if (!ok) {
      for (const item of plan) {
        summary.skipped.push({ command: item.record.command, reason: "Cancelled by user." });
      }
      return summary;
    }
  }
  let aptUpdated = false;
  for (const item of plan) {
    if (item.githubStep) {
      const result = await installGithubBinary({
        command: item.record.command,
        step: item.githubStep,
        platform: options.platform,
        fetchImpl: options.fetchImpl ?? fetch,
        runner,
        log,
      });
      if (!result.ok) {
        summary.failed.push({ command: item.record.command, reason: result.detail });
        continue;
      }
      await recordInstalledTool(options.root, {
        ...item.record,
        installed_at: new Date().toISOString(),
      });
      summary.updated.push(item.record.command);
      continue;
    }
    if (item.record.source === "apt") {
      if (!aptUpdated) {
        await runner(["sudo", "apt-get", "update"]);
        aptUpdated = true;
      }
    }
    let code = 0;
    for (const argv of item.commands) {
      code = await runner(argv);
      if (code !== 0) break;
    }
    if (code !== 0) {
      summary.failed.push({ command: item.record.command, reason: `Update command exited with code ${code}.` });
      continue;
    }
    await recordInstalledTool(options.root, {
      ...item.record,
      installed_at: new Date().toISOString(),
    });
    summary.updated.push(item.record.command);
  }
  return summary;
}

// ---------------------------------------------------------------------------
// Windows is WSL only
// ---------------------------------------------------------------------------

export async function checkWsl(runner: CommandRunner = spawnRunner): Promise<boolean> {
  const code = await runner(["wsl.exe", "--status"]);
  return code === 0;
}

export function wslGuidance(wslAvailable: boolean): string[] {
  if (wslAvailable) {
    return [
      "Windows installs run inside WSL. Open a WSL terminal and run canta there:",
      "  wsl",
      "  canta install",
      "Inside WSL the install works exactly like on Linux.",
    ];
  }
  return [
    "Windows installs run inside WSL, and WSL was not found on this machine.",
    "Install WSL first, then a Linux distribution such as Kali or Ubuntu:",
    "  wsl --install",
    "Then open the WSL terminal and run canta install there.",
  ];
}

// ---------------------------------------------------------------------------
// Interactive picker
// ---------------------------------------------------------------------------

export interface InstallScreenOptions {
  root: string;
  version: string;
  modules: LoadedModule[];
  headerFor: () => string;
  runner?: CommandRunner;
  exists?: (command: string) => Promise<boolean>;
  fetchImpl?: typeof fetch;
}

// The Install tools screen: the same banner and info block as the
// main menu, with the menu text replaced by the tool list. Returns
// true when the console itself should quit.
export async function installScreen(options: InstallScreenOptions): Promise<boolean> {
  const platform = detectPlatform();
  const columns = process.stdout.columns ?? 80;
  if (platform.os === "windows") {
    const available = await checkWsl(options.runner ?? spawnRunner);
    for (const line of wslGuidance(available)) {
      for (const wrapped of wrapText(line, columns)) console.log(wrapped);
    }
    await waitForEnter("Press Enter to return to the main menu.");
    return false;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    const tools = collectInstallableTools(options.modules);
    for (const tool of tools) {
      const resolved = resolveInstallStep(tool, platform);
      const status =
        resolved.kind === "step"
          ? sourceLabel(resolved.step.source)
          : resolved.kind === "unavailable"
            ? `not available: ${resolved.reason}`
            : resolved.kind === "manual"
              ? "manual"
              : "no recipe";
      console.log(`${tool.command.padEnd(20)} ${status}`);
    }
    console.log("Run canta install <tool> to install a tool.");
    return false;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const runner = options.runner ?? spawnRunner;
  const exists = options.exists ?? binaryOnPath;
  const tools = collectInstallableTools(options.modules);

  const statusHint = (
    tool: InstallableTool,
    ready: boolean,
  ): string => {
    if (ready) return "ready";
    const resolved = resolveInstallStep(tool, platform);
    if (resolved.kind === "step") return `not found, ${sourceLabel(resolved.step.source)}`;
    if (resolved.kind === "unavailable") return "not available here";
    if (resolved.kind === "manual") return "manual";
    return "no recipe";
  };

  for (;;) {
    console.log("Checking tools...");
    const checked = await checkToolCommands(
      tools.map((tool) => ({ name: tool.name, command: tool.command })),
    );
    const readyByCommand = new Map(checked.map((tool) => [tool.command, tool.ready]));
    const missing = tools.filter((tool) => !readyByCommand.get(tool.command));
    const installableMissing = missing.filter(
      (tool) => resolveInstallStep(tool, platform).kind === "step",
    );
    const items: MenuItem[] = [
      {
        label: "Install all missing tools",
        hint: `${installableMissing.length} installable`,
      },
      ...tools.map((tool) => ({
        label: tool.command,
        hint: statusHint(tool, readyByCommand.get(tool.command) ?? false),
      })),
      { label: "Back" },
    ];
    const header = () => {
      const lines = [
        options.headerFor(),
        "",
        `Platform: ${platform.os}${platform.wsl ? " (WSL)" : ""}${platform.distro ? `, ${platform.distro}` : ""}`,
        `Tools: ${tools.length - missing.length}/${tools.length} ready`,
        "Pick a tool to install it, or install all missing tools at once.",
      ];
      return lines.join("\n");
    };
    const result = await chooseFromMenu(items, header, {
      footer: "↑ ↓ Navigate | Enter Select | Esc Back | q Quit",
    });
    if (result.kind === "quit" || result.kind === "interrupt") return true;
    if (result.kind === "back") return false;
    if (result.kind === "palette") continue;
    if (result.index === items.length - 1) return false;
    if (result.index === 0) {
      if (installableMissing.length === 0) {
        console.log("All installable tools are already ready.");
        await waitForEnter("Press Enter to return to the tool list.");
        continue;
      }
      console.log(
        `This installs ${installableMissing.length} tools. It can download several GB and take a long time. Tools that fail are skipped.`,
      );
      const summary = await installTools({
        root: options.root,
        version: options.version,
        modules: options.modules,
        commands: installableMissing.map((tool) => tool.command),
        platform,
        runner,
        exists,
        fetchImpl,
        log: (line) => console.log(line),
      });
      printInstallSummary(summary);
      await waitForEnter("Press Enter to return to the tool list.");
      continue;
    }
    const tool = tools[result.index - 1];
    if (!tool) continue;
    if (readyByCommand.get(tool.command)) {
      console.log(`${tool.command} is already ready.`);
      await waitForEnter("Press Enter to return to the tool list.");
      continue;
    }
    const resolved = resolveInstallStep(tool, platform);
    if (resolved.kind === "unavailable") {
      console.log(`${tool.command} is not available here: ${resolved.reason}`);
      await waitForEnter("Press Enter to return to the tool list.");
      continue;
    }
    if (resolved.kind === "manual") {
      console.log(`${tool.command} needs a manual install: ${resolved.note}`);
      if (resolved.url) console.log(`See ${resolved.url}.`);
      await waitForEnter("Press Enter to return to the tool list.");
      continue;
    }
    if (resolved.kind === "none") {
      console.log(`${tool.command} has no install recipe for this platform.`);
      if (resolved.hint) console.log(resolved.hint);
      await waitForEnter("Press Enter to return to the tool list.");
      continue;
    }
    if (tool.recipe?.warning) console.log(`Warning: ${tool.recipe.warning}`);
    const summary = await installTools({
      root: options.root,
      version: options.version,
      modules: options.modules,
      commands: [tool.command],
      platform,
      runner,
      exists,
      fetchImpl,
      log: (line) => console.log(line),
    });
    printInstallSummary(summary);
    await waitForEnter("Press Enter to return to the tool list.");
  }
}

export function printInstallSummary(summary: InstallSummary): void {
  if (summary.installed.length > 0) {
    console.log(`Installed: ${summary.installed.join(", ")}`);
  }
  if (summary.alreadyReady.length > 0) {
    console.log(`Already ready: ${summary.alreadyReady.join(", ")}`);
  }
  for (const skipped of summary.skipped) {
    console.log(`Skipped ${skipped.command}: ${skipped.reason}`);
  }
  for (const failed of summary.failed) {
    console.log(`Failed ${failed.command}: ${failed.reason}`);
  }
  for (const hint of summary.pathHints) {
    console.log(`[i] ${hint}`);
  }
  if (
    summary.installed.length === 0 &&
    summary.alreadyReady.length === 0 &&
    summary.skipped.length === 0 &&
    summary.failed.length === 0
  ) {
    console.log("Nothing to install.");
  }
}

export function printUpdateSummary(summary: UpdateSummary): void {
  if (summary.updated.length > 0) {
    console.log(`Updated: ${summary.updated.join(", ")}`);
  }
  for (const skipped of summary.skipped) {
    console.log(`Skipped ${skipped.command}: ${skipped.reason}`);
  }
  for (const failed of summary.failed) {
    console.log(`Failed ${failed.command}: ${failed.reason}`);
  }
  if (summary.updated.length === 0 && summary.skipped.length === 0 && summary.failed.length === 0) {
    console.log("Nothing to update.");
  }
}
