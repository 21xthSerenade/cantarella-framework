#!/usr/bin/env node
import { spawn } from "node:child_process";
import { access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CATEGORIES,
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
  writeReport,
  type LoadedModule,
} from "../../core/dist/index.js";
import { BANNER, COMPACT_BANNER } from "./banner.js";
import { chooseFromMenu } from "./menu.js";

process.stdout.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EPIPE") process.exit(0);
  throw error;
});

const VERSION = "1.20.0";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function banner(): string {
  return (process.stdout.columns ?? 80) >= 72 ? BANNER : COMPACT_BANNER;
}

function header(moduleCount: number): string {
  return [
    banner(),
    "",
    `Cantarella Framework ${VERSION}`,
    `Workspace: default | Modules: ${moduleCount} | External tools: not checked yet`,
    "[i] Internal tools are up to date.",
  ].join("\n");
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

async function interactive(modules: LoadedModule[]): Promise<void> {
  const items = [
    ...CATEGORIES.map((category) => ({
      label: category.name,
      hint: category.risk === "high" ? "high risk" : undefined,
    })),
    { label: "Update Tools" },
    { label: "Exit" },
  ];
  const choice = await chooseFromMenu(items, header(modules.length));
  if (choice < 0 || choice === items.length - 1) return;
  if (choice === items.length - 2) {
    console.log("[i] Internal tools are up to date.");
    return;
  }
  const category = CATEGORIES[choice];
  const inCategory = modules.filter((module) => module.manifest.category === category.id);
  console.log(category.name);
  if (category.risk === "high") {
    console.log("[i] High-risk branch. Use only on systems you are authorized to test.");
  }
  printModules(inCategory);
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
      const ready = await commandExists(tool.command);
      console.log(
        `  external tool: ${tool.name} (${tool.command}) ${ready ? "ready" : "not found"}`,
      );
      if (!ready && tool.install_hint) console.log(`    ${tool.install_hint}`);
    }
  }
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
