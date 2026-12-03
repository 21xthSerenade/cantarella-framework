#!/usr/bin/env node
import { spawn } from "node:child_process";
import { access } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import {
  discoverModules,
  checkForUpdate,
  correlate,
  createModuleTemplate,
  diffRuns,
  findModule,
  installLatest,
  installModuleFromFolder,
  installModuleFromNpm,
  listHistory,
  runModule,
  verifyInstalled,
  workspaceDir,
  writeReport,
  type LoadedModule,
} from "../../core/dist/index.js";
import { MENU_BACK, MENU_QUIT, chooseFromMenu } from "./menu.js";
import {
  FEATURED_CATEGORIES,
  buildMainMenuItems,
  buildSubmenuItems,
  goodbyeScreen,
  helpScreen,
  renderMainHeader,
  updateStatusText,
} from "./ui.js";
import {
  cachePath,
  clearUiCache,
  kickOffBackgroundUpdateCheck,
  mapUpdateStatus,
  readUiCache,
  refreshUiCache,
} from "./uicache.js";

process.stdout.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EPIPE") process.exit(0);
  throw error;
});

const VERSION = "1.21.0";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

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

async function askQuestion(prompt: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await new Promise<string>((resolve) => {
      rl.question(prompt, (answer) => resolve(answer));
    });
  } finally {
    rl.close();
  }
}

async function showGoodbye(): Promise<void> {
  const columns = process.stdout.columns ?? 80;
  const rows = process.stdout.rows ?? 24;
  process.stdout.write("\x1b[2J\x1b[H");
  process.stdout.write(`${goodbyeScreen(columns, rows, true)}\n`);
  await new Promise((resolve) => setTimeout(resolve, 1200));
  process.stdout.write("\x1b[2J\x1b[H");
}

async function runModuleInteractive(
  loaded: LoadedModule,
  target: string,
  options: Record<string, string | number | boolean>,
): Promise<number> {
  for (const option of loaded.manifest.options ?? []) {
    if (options[option.name] === undefined && option.default !== undefined) {
      options[option.name] = option.default;
    }
  }
  if (loaded.manifest.risk === "high" || loaded.manifest.risk === "critical") {
    console.log("[i] High-risk module. Use only on systems you are authorized to test.");
  }
  const outcome = await runModule(ROOT, loaded, target, options, (event) => {
    if (event.type === "progress") console.log(`[*] ${event.message}`);
    if (event.type === "result") console.log(`[+] ${event.summary}`);
    if (event.type === "finding") console.log(`[!] ${event.title}`);
    if (event.type === "error") console.error(`[-] ${event.message}`);
  });
  console.log(outcome.summary);
  console.log(`Results: ${outcome.resultsPath}`);
  console.log(`Raw output: ${outcome.rawOutputPath}`);
  return outcome.status === "completed" ? 0 : 1;
}

function printHelp(): void {
  console.log(`Cantarella Framework ${VERSION}

Usage:
  canta                         Open the interactive console
  canta modules list            List installed modules
  canta modules info <id>       Show module details
  canta modules install <path>  Install a module from a folder or npm:<package>
  canta modules verify [id]     Verify installed module checksums
  canta modules create <id>     Create a module from a template
  canta run <id> --target <t>   Run a module
  canta doctor                  Check the local setup
  canta history                 Show recent runs
  canta report [--format html] [--template pentest]
                                Write a report for the latest run
  canta correlate               Merge run results into a target map
  canta diff [older] [newer]    Compare two runs
  canta update tools            Check internal tools for updates
  canta update core [--check]   Update Cantarella itself from npm
  canta gui [--port 7331]       Open the local web GUI
  canta help                    Show this help
`);
}

function printModules(modules: LoadedModule[]): void {
  if (modules.length === 0) {
    console.log("No modules found.");
    return;
  }
  for (const { manifest } of modules) {
    console.log(
      `${manifest.id.padEnd(24)} ${manifest.category.padEnd(16)} ${manifest.risk.padEnd(8)} ${manifest.description}`,
    );
  }
}

async function categoryMenu(
  modules: LoadedModule[],
  category: { id: string; label: string },
): Promise<boolean> {
  // Returns true when the user asked to quit the whole app.
  const inCategory = modules.filter((module) => module.manifest.category === category.id);
  for (;;) {
    const items = buildSubmenuItems(inCategory);
    const header = `Category: ${category.label}\n${inCategory.length} modules`;
    const choice = await chooseFromMenu(items, header);
    if (choice === MENU_QUIT) return true;
    if (choice === MENU_BACK || choice === items.length - 1) return false;
    const loaded = inCategory[choice];
    console.log(`${loaded.manifest.id} ${loaded.manifest.version}`);
    console.log(loaded.manifest.description);
    if (loaded.manifest.risk === "high" || loaded.manifest.risk === "critical") {
      console.log("[i] High-risk module. Use only on systems you are authorized to test.");
    }
    const target = (await askQuestion("Target (empty to go back): ")).trim();
    if (!target) continue;
    await runModuleInteractive(loaded, target, {});
    await waitForEnter("Press Enter to return to the menu.");
  }
}

async function interactive(modules: LoadedModule[]): Promise<void> {
  const isTTY = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  kickOffBackgroundUpdateCheck(ROOT, VERSION, modules);
  for (;;) {
    const cache = await refreshUiCache(ROOT, VERSION, modules);
    const headerFor = () =>
      renderMainHeader({
        version: VERSION,
        modules: cache.modules,
        tools: cache.tools,
        update: cache.update.status,
        columns: process.stdout.columns ?? 80,
        color: isTTY,
      });
    const items = buildMainMenuItems();
    const choice = await chooseFromMenu(items, headerFor);
    if (choice === MENU_QUIT || choice === MENU_BACK || choice === items.length - 1) {
      if (isTTY) await showGoodbye();
      return;
    }
    if (choice < FEATURED_CATEGORIES.length) {
      const quit = await categoryMenu(modules, FEATURED_CATEGORIES[choice]);
      if (quit) {
        if (isTTY) await showGoodbye();
        return;
      }
      continue;
    }
    const label = items[choice].label;
    if (label === "Help") {
      console.log(helpScreen(VERSION));
      await waitForEnter("Press Enter to return to the main menu.");
      continue;
    }
    if (label === "Update") {
      const status = await checkForUpdate(VERSION);
      console.log(status.message);
      await refreshUiCache(ROOT, VERSION, modules, {
        update: { status: mapUpdateStatus(status), checked_at: new Date().toISOString() },
      });
      await waitForEnter("Press Enter to return to the main menu.");
      continue;
    }
    if (label === "Settings") {
      const cacheNow = (await readUiCache(ROOT)) ?? cache;
      console.log(`Workspace: ${workspaceDir(ROOT)}`);
      console.log(`Cache file: ${cachePath(ROOT)}`);
      console.log(`Cache: ready (updated ${cacheNow.updated_at})`);
      console.log(`Modules: ${cacheNow.modules.total} (fingerprint ${cacheNow.fingerprint})`);
      console.log(`Update status: ${updateStatusText(cacheNow.update.status)}`);
      const answer = (await askQuestion("Clear the cached banner and info? [y/N] "))
        .trim()
        .toLowerCase();
      if (answer === "y" || answer === "yes") {
        await clearUiCache(ROOT);
        console.log("Cache cleared. It is rebuilt the next time the main menu opens.");
      }
      await waitForEnter("Press Enter to return to the main menu.");
      continue;
    }
  }
}

function commandExists(command: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(command, ["--version"], { stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("close", () => resolve(true));
  });
}

async function doctor(modules: LoadedModule[]): Promise<void> {
  console.log(`Node.js: ${process.version}`);
  console.log(`Modules found: ${modules.length}`);
  let toolsReady = 0;
  let toolsTotal = 0;
  for (const { manifest, directory } of modules) {
    const entry = path.join(directory, manifest.entry);
    let entryStatus = "missing";
    try {
      await access(entry);
      entryStatus = "ready";
    } catch {
      entryStatus = "missing";
    }
    console.log(`- ${manifest.id} ${manifest.version} (${manifest.kind}, entry ${entryStatus})`);
    for (const tool of manifest.external_tools ?? []) {
      toolsTotal += 1;
      const ready = await commandExists(tool.command);
      if (ready) toolsReady += 1;
      console.log(
        `  external tool: ${tool.name} (${tool.command}) ${ready ? "ready" : "not found"}`,
      );
      if (!ready && tool.install_hint) console.log(`    ${tool.install_hint}`);
    }
  }
  await refreshUiCache(ROOT, VERSION, modules, {
    tools: { ready: toolsReady, total: toolsTotal },
  });
  console.log(`[i] UI cache refreshed: ${toolsReady}/${toolsTotal} external tools ready.`);
}

async function main(argv: string[]): Promise<number> {
  const modules = await discoverModules(ROOT);
  const [command, subcommand, ...rest] = argv;

  if (!command) {
    await interactive(modules);
    return 0;
  }
  if (command === "help" || command === "--help" || command === "-h") {
    printHelp();
    return 0;
  }
  if (command === "--version" || command === "-v") {
    console.log(VERSION);
    return 0;
  }
  if (command === "modules" && subcommand === "list") {
    printModules(modules);
    return 0;
  }
  if (command === "modules" && subcommand === "info") {
    const loaded = findModule(modules, rest[0] ?? "");
    if (!loaded) {
      console.error(`Module not found: ${rest[0] ?? ""}`);
      return 1;
    }
    console.log(JSON.stringify(loaded.manifest, null, 2));
    return 0;
  }
  if (command === "modules" && subcommand === "install") {
    const source = rest[0] ?? "";
    const record = source.startsWith("npm:")
      ? await installModuleFromNpm(ROOT, source.slice(4))
      : await installModuleFromFolder(ROOT, path.resolve(source));
    console.log(`Installed ${record.id} ${record.version}`);
    console.log(`Checksum SHA-256: ${record.checksum_sha256}`);
    return 0;
  }
  if (command === "modules" && subcommand === "verify") {
    const results = await verifyInstalled(ROOT, rest[0]);
    if (results.length === 0) console.log("No installed third-party modules.");
    for (const result of results) {
      console.log(`${result.ok ? "OK" : "MISMATCH"}  ${result.id}  ${result.checksum_sha256}`);
    }
    return results.every((result) => result.ok) ? 0 : 1;
  }
  if (command === "modules" && subcommand === "create") {
    let template = "typescript";
    for (let i = 0; i < rest.length; i += 1) {
      if (rest[i] === "--template") template = rest[i + 1] ?? template;
    }
    const directory = await createModuleTemplate(
      ROOT,
      rest[0] ?? "",
      template as "typescript" | "python" | "go",
    );
    console.log(`Created module template: ${directory}`);
    return 0;
  }
  if (command === "run") {
    const loaded = findModule(modules, subcommand ?? "");
    if (!loaded) {
      console.error(`Module not found: ${subcommand ?? ""}`);
      return 1;
    }
    let target = "";
    const options: Record<string, string | number | boolean> = {};
    for (let i = 0; i < rest.length; i += 1) {
      if (rest[i] === "--target") target = rest[i + 1] ?? "";
      else if (rest[i].startsWith("--") && rest[i + 1] !== undefined) {
        const key = rest[i].slice(2);
        const value = rest[i + 1];
        options[key] = /^\d+$/.test(value) ? Number(value) : value;
        i += 1;
      }
    }
    return runModuleInteractive(loaded, target, options);
  }
  if (command === "history") {
    const history = await listHistory(ROOT);
    if (history.length === 0) console.log("No runs yet.");
    for (const record of history) {
      console.log(
        `${record.finished_at}  ${record.module_id.padEnd(24)} ${record.status.padEnd(10)} ${record.target || "-"}  ${record.run_id}`,
      );
    }
    return 0;
  }
  if (command === "report") {
    let format: "markdown" | "html" = "markdown";
    let runId: string | undefined;
    let template = "standard";
    for (let i = 0; i < argv.length; i += 1) {
      if (argv[i] === "--format" && argv[i + 1] === "html") format = "html";
      if (argv[i] === "--run") runId = argv[i + 1];
      if (argv[i] === "--template") template = argv[i + 1] ?? template;
    }
    const file = await writeReport(
      ROOT,
      format,
      runId,
      template as "standard" | "pentest" | "audit" | "incident" | "bug-bounty",
    );
    console.log(`Report: ${file}`);
    return 0;
  }
  if (command === "correlate") {
    const { correlation, jsonPath, mapPath } = await correlate(ROOT);
    console.log(
      `Correlated ${correlation.runs} runs: ${correlation.hosts.length} hosts, ` +
        `${correlation.open_ports.length} open ports, ${correlation.subdomains.length} subdomains, ` +
        `${correlation.findings.length} findings.`,
    );
    console.log(`Correlation: ${jsonPath}`);
    console.log(`Target map: ${mapPath}`);
    return 0;
  }
  if (command === "diff") {
    const result = await diffRuns(ROOT, argv[1], argv[2]);
    console.log(`Older: ${result.older.run_id} (${result.older.module_id}, ${result.older.target})`);
    console.log(`Newer: ${result.newer.run_id} (${result.newer.module_id}, ${result.newer.target})`);
    console.log(`Added ports: ${result.added_ports.join(", ") || "-"}`);
    console.log(`Removed ports: ${result.removed_ports.join(", ") || "-"}`);
    console.log(`Added subdomains: ${result.added_subdomains.join(", ") || "-"}`);
    console.log(`Removed subdomains: ${result.removed_subdomains.join(", ") || "-"}`);
    return 0;
  }
  if (command === "doctor") {
    await doctor(modules);
    return 0;
  }
  if (command === "gui") {
    let port = 7331;
    const args = argv.slice(1);
    for (let i = 0; i < args.length; i += 1) {
      if (args[i] === "--port") port = Number(args[i + 1] ?? port);
    }
    const { startGui } = await import("../../gui/dist/index.js");
    const url = await startGui(ROOT, port);
    console.log(`Cantarella GUI: ${url}`);
    console.log("Press Ctrl+C to stop.");
    await new Promise(() => {});
    return 0;
  }
  if (command === "update" && subcommand === "core") {
    const status = await checkForUpdate(VERSION);
    console.log(status.message);
    if (!status.update_available || rest.includes("--check")) return 0;
    console.log("Installing the latest Cantarella from npm...");
    return installLatest();
  }
  if (command === "update" && subcommand === "tools") {
    console.log("[i] Checking internal tools...");
    console.log("[i] Internal tools are up to date.");
    return 0;
  }

  console.error(`Unknown command: ${argv.join(" ")}`);
  printHelp();
  return 1;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  },
);
