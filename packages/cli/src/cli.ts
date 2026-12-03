#!/usr/bin/env node
import { access } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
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
  workspaceDir,
  writeReport,
  type LoadedModule,
} from "../../core/dist/index.js";
import { checkToolCommands, countExternalTools } from "./doctor.js";
import {
  checkWsl,
  collectInstallableTools,
  detectPlatform,
  installScreen,
  installTools,
  printInstallSummary,
  printUpdateSummary,
  resolveInstallStep,
  updateTools,
  wslGuidance,
} from "./install-tools.js";
import { checkNodeVersion, ensureFirstRun } from "./firstrun.js";
import {
  buildPaletteEntries,
  chooseFromMenu,
  parsePromptCommand,
  requestMenuRedraw,
  type MenuResult,
  type PaletteEntry,
} from "./menu.js";
import {
  CLEAR_SCREEN_FULL,
  buildMainMenuItems,
  buildSubmenuItems,
  divider,
  goodbyeScreen,
  helpScreen,
  renderMainHeader,
  updateStatusText,
  wrapText,
} from "./ui.js";
import { openInApp, openInBrowser, parseGuiArgs } from "./open.js";
import {
  cachePath,
  clearUiCache,
  doctorCheckDue,
  kickOffBackgroundUpdateCheck,
  mapUpdateStatus,
  readUiCache,
  refreshUiCache,
  type UiCache,
} from "./uicache.js";

process.stdout.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EPIPE") process.exit(0);
  throw error;
});

const VERSION = "1.23.0";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

// Latest UI cache seen by this process. The background doctor refreshes
// it when its result lands, so the main menu header updates on the next
// redraw without waiting for the next menu iteration.
let currentUiCache: UiCache | null = null;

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
  process.stdout.write(CLEAR_SCREEN_FULL);
  process.stdout.write(`${goodbyeScreen(columns, rows, true)}\n`);
  await new Promise((resolve) => setTimeout(resolve, 1200));
  process.stdout.write(CLEAR_SCREEN_FULL);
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
  canta install [tool...]       Install external tools
  canta install --category <c>  Install the tools of one category
  canta install --all [--yes]   Install all missing installable tools
  canta pkg ...                 Same as canta install
  canta history                 Show recent runs
  canta report [--format html] [--template pentest]
                                Write a report for the latest run
  canta correlate               Merge run results into a target map
  canta diff [older] [newer]    Compare two runs
  canta update tools [--all]    Update tools installed by canta
  canta update core [--check]   Update Cantarella itself from npm
  canta gui [--port 7331] [--app]  Open the local web GUI
  canta help                    Show this help
`);
}

async function updateCore(): Promise<void> {
  console.log("Checking for core updates...");
  const status = await checkForUpdate(VERSION);
  console.log(status.message);
  if (!status.update_available || !status.latest) return;
  console.log(`Installing ${status.latest}...`);
  await installLatest();
}

async function startGui(): Promise<void> {
  const { startGui: start } = await import("../../gui/dist/index.js");
  const url = await start(ROOT, 7331);
  console.log(`Cantarella GUI: ${url}`);
  console.log("Press Ctrl+C to stop.");
  await new Promise(() => {});
}

// The GUI server running from the interactive console, if any. Kept in
// one place so Back leaves it running, Stop GUI and Ctrl+C stop only
// it, and quitting the console stops it too.
interface GuiHandle {
  url: string;
  port: number;
  stop: () => Promise<void>;
}

const GUI_PORT = 7331;
const GUI_URL = `http://127.0.0.1:${GUI_PORT}`;

let guiHandle: GuiHandle | null = null;

async function ensureGuiServer(): Promise<GuiHandle> {
  if (guiHandle) return guiHandle;
  const { createGuiServer } = await import("../../gui/dist/index.js");
  const port = GUI_PORT;
  const server = createGuiServer(ROOT, {
    onStop: () => {
      void stopGuiServer();
      requestMenuRedraw();
    },
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
  const stop = () =>
    new Promise<void>((resolve) => {
      try {
        server.closeAllConnections?.();
      } catch {
        // Older Node without closeAllConnections: close still works.
      }
      server.close(() => resolve());
    });
  guiHandle = { url: `http://127.0.0.1:${port}`, port, stop };
  return guiHandle;
}

async function stopGuiServer(): Promise<void> {
  const handle = guiHandle;
  guiHandle = null;
  if (handle) await handle.stop();
}

// Header for screens that sit on top of the main menu: the same banner
// and info block, re-evaluated on every redraw.
function mainHeader(cache: UiCache | null): string {
  const live = currentUiCache ?? cache;
  return renderMainHeader({
    version: VERSION,
    modules: live?.modules ?? { total: 0, wrappers: 0, native: 0 },
    tools: live?.tools ?? null,
    update: live?.update.status ?? "unknown",
    columns: process.stdout.columns ?? 80,
    color: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  });
}

// Message for a GUI start failure. Shared by the lazy start on open.
function guiStartMessage(error: unknown): string {
  return (error as NodeJS.ErrnoException).code === "EADDRINUSE"
    ? "Port 7331 is already in use. Another GUI may already be running."
    : `Could not start the GUI: ${error instanceof Error ? error.message : String(error)}`;
}

// The GUI info screen: banner, info block and bottom bar stay, only the
// menu text is replaced by the GUI info. Returns true when the console
// itself should quit. The server is NOT started when the screen opens:
// it starts only when the user picks Open in browser or Open in PWA, so
// the status honestly reads stopped until then. The status is watched
// live, so stopping the GUI from the web page flips it to stopped
// without waiting for a keypress.
async function guiScreen(headerFor: () => string): Promise<boolean> {
  const columns = process.stdout.columns ?? 80;
  const header = () => {
    const live = guiHandle;
    const status = live ? "running" : "stopped";
    const infoLines = [
      "",
      "Web GUI",
      ...wrapText(`URL: ${GUI_URL}`, columns),
      `Port: ${GUI_PORT}`,
      `Status: ${status}`,
      "",
      "Open the GUI in the browser or as an installed app.",
    ];
    return `${headerFor()}\n${infoLines.join("\n")}`;
  };

  // Redraw only when the status flips, so the screen stays still the
  // rest of the time. Cheap: one null check per tick, no busy loop.
  let lastStatus = guiHandle ? "running" : "stopped";
  const watcher = setInterval(() => {
    const now = guiHandle ? "running" : "stopped";
    if (now !== lastStatus) {
      lastStatus = now;
      requestMenuRedraw();
    }
  }, 500);
  watcher.unref();

  try {
    for (;;) {
      const items = [
        { label: "Open in browser" },
        { label: "Open in PWA" },
        { label: "Stop GUI" },
        { label: "Back to menu" },
      ];
      const result = await chooseFromMenu(items, header, {
        ctrlC: "interrupt",
        footer: "↑ ↓ Navigate | Enter Select | Esc Back | Ctrl+C Stop GUI",
      });
      if (result.kind === "index") {
        if (result.index === 0 || result.index === 1) {
          // Lazy start: the server may already run from an earlier
          // visit, or have been stopped from the web page. Opening it
          // again starts it back up.
          if (!guiHandle) {
            try {
              await ensureGuiServer();
              lastStatus = "running";
            } catch (error) {
              for (const line of wrapText(guiStartMessage(error), columns)) console.log(line);
              await waitForEnter("Press Enter to return to the main menu.");
              return false;
            }
          }
        }
        if (result.index === 0) {
          const opened = await openInBrowser(GUI_URL);
          if (!opened) {
            for (const line of wrapText(
              `Could not open a browser. Open this URL by hand: ${GUI_URL}`,
              columns,
            )) {
              console.log(line);
            }
            await waitForEnter("Press Enter to continue.");
          }
          continue;
        }
        if (result.index === 1) {
          const opened = await openInApp(GUI_URL);
          if (opened.hint) {
            for (const line of wrapText(opened.hint, columns)) console.log(line);
          }
          if (!opened.opened) {
            await waitForEnter("Press Enter to continue.");
          }
          continue;
        }
        if (result.index === 2) {
          await stopGuiServer();
          return false;
        }
        return false;
      }
      if (result.kind === "back") return false;
      if (result.kind === "interrupt") {
        await stopGuiServer();
        return false;
      }
      if (result.kind === "quit") return true;
      continue;
    }
  } finally {
    clearInterval(watcher);
  }
}

async function showSettings(root: string, cache: UiCache | null): Promise<void> {
  console.log(`Workspace: ${workspaceDir(root)}`);
  console.log(`Cache: ${cachePath(root)}`);
  console.log(`Update status: ${updateStatusText(cache?.update.status ?? "unknown")}`);
  console.log(
    `External tools: ${cache?.tools ? `${cache.tools.ready}/${cache.tools.total} ready` : "not checked yet"}`,
  );
  console.log(`Node: ${process.version}`);
}

async function runModuleById(root: string, moduleId: string, target: string): Promise<void> {
  const modules = await discoverModules(root);
  const module = findModule(modules, moduleId);
  if (!module) {
    console.log(`Module not found: ${moduleId}`);
    return;
  }
  console.log(`Running ${moduleId} on ${target || "localhost"}...`);
  const outcome = await runModule(root, module, target || "localhost");
  console.log(outcome.summary);
}

// Shared install entry point for the `canta install` command, the
// `canta pkg` alias, and the `install` prompt command. Returns the
// process exit code and, for the interactive console, whether the
// console itself should quit.
async function installCommand(
  modules: LoadedModule[],
  args: string[],
  headerFor: () => string,
): Promise<{ code: number; quit: boolean }> {
  if (args.includes("--help") || args.includes("-h")) {
    console.log(`Usage:
  canta install                  Open the tool install picker
  canta install <tool>...        Install one or more tools by command name
  canta install --category <c>   Install the tools of one category
  canta install --all            Install all missing installable tools
  canta install --yes            Skip the confirmation prompt
  canta pkg ...                  Same as canta install`);
    return { code: 0, quit: false };
  }
  const platform = detectPlatform();
  if (platform.os === "windows") {
    const available = await checkWsl();
    for (const line of wslGuidance(available)) console.log(line);
    return { code: 1, quit: false };
  }
  const autoConfirm = args.includes("--yes") || args.includes("-y");
  const rest = args.filter((arg) => arg !== "--yes" && arg !== "-y");
  if (rest.includes("--all")) {
    const named = rest.filter((arg) => !arg.startsWith("--"));
    if (named.length > 0) {
      console.error("Cannot combine --all with tool names.");
      return { code: 1, quit: false };
    }
    const tools = collectInstallableTools(modules);
    const checked = await checkToolCommands(
      tools.map((tool) => ({ name: tool.name, command: tool.command })),
    );
    const ready = new Map(checked.map((tool) => [tool.command, tool.ready]));
    const missing = tools.filter(
      (tool) => !ready.get(tool.command) && resolveInstallStep(tool, platform).kind === "step",
    );
    if (missing.length === 0) {
      console.log("All installable tools are already ready.");
      return { code: 0, quit: false };
    }
    console.log(
      `This installs ${missing.length} tools. It can download several GB and take a long time. Tools that fail are skipped.`,
    );
    const summary = await installTools({
      root: ROOT,
      version: VERSION,
      modules,
      commands: missing.map((tool) => tool.command),
      platform,
      autoConfirm,
      log: (line) => console.log(line),
    });
    printInstallSummary(summary);
    return { code: summary.failed.length > 0 ? 1 : 0, quit: false };
  }
  const categoryIndex = rest.indexOf("--category");
  if (categoryIndex >= 0) {
    const category = rest[categoryIndex + 1] ?? "";
    const tools = collectInstallableTools(modules).filter((tool) =>
      tool.categories.includes(category),
    );
    if (tools.length === 0) {
      console.error(`No tools found for category: ${category}`);
      return { code: 1, quit: false };
    }
    const summary = await installTools({
      root: ROOT,
      version: VERSION,
      modules,
      commands: tools.map((tool) => tool.command),
      platform,
      autoConfirm,
      log: (line) => console.log(line),
    });
    printInstallSummary(summary);
    return { code: summary.failed.length > 0 ? 1 : 0, quit: false };
  }
  const named = rest.filter((arg) => !arg.startsWith("--"));
  if (named.length > 0) {
    const summary = await installTools({
      root: ROOT,
      version: VERSION,
      modules,
      commands: named,
      platform,
      autoConfirm,
      log: (line) => console.log(line),
    });
    printInstallSummary(summary);
    return { code: summary.failed.length > 0 ? 1 : 0, quit: false };
  }
  const quit = await installScreen({
    root: ROOT,
    version: VERSION,
    modules,
    headerFor,
  });
  return { code: 0, quit };
}

async function updateToolsCommand(modules: LoadedModule[], args: string[]): Promise<number> {
  const platform = detectPlatform();
  if (platform.os === "windows") {
    const available = await checkWsl();
    for (const line of wslGuidance(available)) console.log(line);
    return 1;
  }
  const summary = await updateTools({
    root: ROOT,
    version: VERSION,
    modules,
    platform,
    all: args.includes("--all"),
    autoConfirm: args.includes("--yes") || args.includes("-y"),
    log: (line) => console.log(line),
  });
  printUpdateSummary(summary);
  return summary.failed.length > 0 ? 1 : 0;
}

// One shared command runner for the prompt, the palette, and the menu
// items. Returns true when the menu should quit.
async function runMenuCommand(
  command: string,
  root: string,
  modules: LoadedModule[],
  cache: UiCache | null,
): Promise<boolean> {
  const parsed = parsePromptCommand(command);
  if (!parsed) return false;
  switch (parsed.name) {
    case "help":
      console.log(helpScreen(VERSION));
      return false;
    case "doctor":
      await doctor(modules);
      return false;
    case "modules":
      if (parsed.args[0] === "list") {
        printModules(modules);
      } else {
        console.log("Usage: modules list");
      }
      return false;
    case "run": {
      if (!parsed.args[0]) {
        console.log("Usage: run <module> <target>");
        return false;
      }
      await runModuleById(root, parsed.args[0], parsed.args[1] ?? "localhost");
      return false;
    }
    case "update":
      if (parsed.args[0] === "tools") {
        await updateToolsCommand(modules, parsed.args.slice(1));
        return false;
      }
      await updateCore();
      return false;
    case "install":
    case "pkg": {
      const result = await installCommand(modules, parsed.args, () => mainHeader(cache));
      return result.quit;
    }
    case "gui":
      return guiScreen(() => mainHeader(cache));
    case "settings":
      await showSettings(root, cache);
      return false;
    case "exit":
    case "quit":
      return true;
    default:
      console.log(`Unknown command: ${parsed.name}. Type "help" for a list of commands.`);
      return false;
  }
}

async function handlePaletteSelection(
  entry: PaletteEntry,
  root: string,
  modules: LoadedModule[],
  cache: UiCache | null,
): Promise<{ quit: boolean; jumpTo?: string }> {
  if (entry.kind === "command") {
    const quit = await runMenuCommand(entry.id ?? entry.label, root, modules, cache);
    return { quit };
  }
  if (entry.kind === "module") {
    await runModuleById(root, entry.id ?? "", "localhost");
    await waitForEnter("Press Enter to return to the menu.");
    return { quit: false };
  }
  if (entry.kind === "category") {
    return { quit: false, jumpTo: entry.id };
  }
  return { quit: false };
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
  category: { id: string; name: string },
  paletteEntries: PaletteEntry[],
): Promise<{ quit: boolean; jumpTo?: string }> {
  const inCategory = modules.filter((module) => module.manifest.category === category.id);
  for (;;) {
    const items = buildSubmenuItems(inCategory);
    const header = `Category: ${category.name}\n${inCategory.length} modules`;
    const result = await chooseFromMenu(items, header, {
      palette: paletteEntries,
      onCommand: async (command) => runMenuCommand(command, ROOT, modules, currentUiCache),
    });
    if (result.kind === "quit") return { quit: true };
    if (result.kind === "back") return { quit: false };
    if (result.kind === "interrupt") return { quit: true };
    if (result.kind === "palette") {
      const nav = await handlePaletteSelection(result.entry, ROOT, modules, currentUiCache);
      if (nav.quit) return { quit: true };
      if (nav.jumpTo) return { quit: false, jumpTo: nav.jumpTo };
      continue;
    }
    if (result.index === items.length - 1) return { quit: false };
    const loaded = inCategory[result.index];
    if (!loaded) continue;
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
  try {
    await interactiveLoop(modules);
  } finally {
    // Quitting the console must never leave a GUI server behind.
    await stopGuiServer();
  }
}

async function interactiveLoop(modules: LoadedModule[]): Promise<void> {
  const isTTY = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  kickOffBackgroundUpdateCheck(ROOT, VERSION, modules);
  kickOffBackgroundDoctorCheck(ROOT, modules);
  const paletteEntries = buildPaletteEntries(CATEGORIES, modules);
  let openCategory: { id: string; name: string } | null = null;
  for (;;) {
    if (openCategory) {
      const category = openCategory;
      openCategory = null;
      const nav = await categoryMenu(modules, category, paletteEntries);
      if (nav.quit) {
        if (isTTY) await showGoodbye();
        return;
      }
      if (nav.jumpTo) {
        openCategory = CATEGORIES.find((entry) => entry.id === nav.jumpTo) ?? null;
      }
      continue;
    }
    const cache = await refreshUiCache(ROOT, VERSION, modules);
    // The header is re-evaluated on every redraw, so it picks up the
    // background doctor result (currentUiCache) as soon as it lands.
    const headerFor = () => {
      const live = currentUiCache ?? cache;
      return renderMainHeader({
        version: VERSION,
        modules: live.modules,
        tools: live.tools,
        update: live.update.status,
        columns: process.stdout.columns ?? 80,
        color: isTTY,
      });
    };
    const items = buildMainMenuItems(CATEGORIES);
    const result = await chooseFromMenu(items, headerFor, {
      palette: paletteEntries,
      onCommand: async (command) => runMenuCommand(command, ROOT, modules, currentUiCache),
    });
    if (result.kind === "quit" || result.kind === "back") {
      if (isTTY) await showGoodbye();
      return;
    }
    if (result.kind === "interrupt") {
      if (isTTY) await showGoodbye();
      return;
    }
    if (result.kind === "palette") {
      const nav = await handlePaletteSelection(result.entry, ROOT, modules, currentUiCache);
      if (nav.quit) {
        if (isTTY) await showGoodbye();
        return;
      }
      if (nav.jumpTo) {
        openCategory = CATEGORIES.find((entry) => entry.id === nav.jumpTo) ?? null;
      }
      continue;
    }
    const index = result.index;
    if (index === items.length - 1) {
      if (isTTY) await showGoodbye();
      return;
    }
    if (index < CATEGORIES.length) {
      openCategory = CATEGORIES[index];
      continue;
    }
    const label = items[index].label;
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
    if (label === "GUI") {
      const quit = await guiScreen(headerFor);
      if (quit) {
        if (isTTY) await showGoodbye();
        return;
      }
      continue;
    }
    if (label === "Install tools") {
      const quit = await installScreen({
        root: ROOT,
        version: VERSION,
        modules,
        headerFor,
      });
      if (quit) {
        if (isTTY) await showGoodbye();
        return;
      }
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

async function doctor(modules: LoadedModule[]): Promise<void> {
  console.log(`Node.js: ${process.version}`);
  console.log(`Modules found: ${modules.length}`);
  const allTools: { name: string; command: string }[] = [];
  for (const { manifest } of modules) {
    for (const tool of manifest.external_tools ?? []) {
      allTools.push({ name: tool.name, command: tool.command });
    }
  }
  const checked = await checkToolCommands(allTools);
  const readyByCommand = new Map(checked.map((tool) => [tool.command, tool.ready]));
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
      const ready = readyByCommand.get(tool.command) ?? false;
      if (ready) toolsReady += 1;
      console.log(
        `  external tool: ${tool.name} (${tool.command}) ${ready ? "ready" : "not found"}`,
      );
      if (!ready && tool.install_hint) console.log(`    ${tool.install_hint}`);
    }
  }
  await refreshUiCache(ROOT, VERSION, modules, {
    tools: { ready: toolsReady, total: toolsTotal },
    tools_checked_at: new Date().toISOString(),
  });
  currentUiCache = await readUiCache(ROOT);
  console.log(`[i] UI cache refreshed: ${toolsReady}/${toolsTotal} external tools ready.`);
}

// Fire and forget. When the console opens, tool detection runs in the
// background so the External tools line fills in without ever blocking
// the menu. A cached result that is still fresh is used as is. A failed
// run only leaves the line as not checked yet.
export function kickOffBackgroundDoctorCheck(
  root: string,
  modules: LoadedModule[],
): void {
  void (async () => {
    try {
      const cache = await readUiCache(root);
      if (!doctorCheckDue(cache)) return;
      const counts = await countExternalTools(modules);
      await refreshUiCache(root, VERSION, modules, {
        tools: counts,
        tools_checked_at: new Date().toISOString(),
      });
      currentUiCache = await readUiCache(root);
      requestMenuRedraw();
    } catch {
      // A failed background check must never surface anywhere.
    }
  })();
}

async function main(argv: string[]): Promise<number> {
  // First-run setup lives here now, not in a postinstall script, so a
  // global install never triggers an install-scripts warning.
  const nodeError = checkNodeVersion();
  if (nodeError !== null) {
    console.error(nodeError);
    return 1;
  }
  await ensureFirstRun(ROOT);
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
    const { port, app } = parseGuiArgs(argv.slice(1));
    const { startGui } = await import("../../gui/dist/index.js");
    let url: string;
    try {
      url = await startGui(ROOT, port);
    } catch (error) {
      const columns = process.stdout.columns ?? 80;
      const message =
        (error as NodeJS.ErrnoException).code === "EADDRINUSE"
          ? `Port ${port} is already in use. Another GUI may already be running.`
          : `Could not start the GUI: ${error instanceof Error ? error.message : String(error)}`;
      for (const line of wrapText(message, columns)) console.log(line);
      return 1;
    }
    const columns = process.stdout.columns ?? 80;
    for (const line of wrapText(`Cantarella GUI: ${url}`, columns)) console.log(line);
    const opened = app ? await openInApp(url) : { opened: await openInBrowser(url) };
    if (app && opened.hint) {
      for (const line of wrapText(opened.hint, columns)) console.log(line);
    }
    if (!opened.opened) {
      for (const line of wrapText("Could not open a browser. Open the URL above by hand.", columns)) {
        console.log(line);
      }
    }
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
  if (command === "install" || command === "pkg") {
    const result = await installCommand(
      modules,
      [subcommand, ...rest].filter((arg): arg is string => arg !== undefined),
      () => `Cantarella Framework ${VERSION}\n\nInstall tools`,
    );
    return result.code;
  }
  if (command === "update" && subcommand === "tools") {
    return updateToolsCommand(modules, rest);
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
