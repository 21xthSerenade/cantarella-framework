import {
  BANNER,
  COMPACT_BANNER,
  GOODBYE_BANNER,
  GOODBYE_COMPACT_BANNER,
  PLAIN_BANNER,
  centerLines,
  selectBanner,
  selectGoodbyeBanner,
} from "./banner.js";
import type { MenuItem } from "./menu.js";
import type { UiCache, UpdateStatusValue } from "./uicache.js";

// Main menu rendering: banner, info block, dividers, menu items, prompt,
// key hints. Hatsune Miku teal (#39C5BB) is the primary accent. There is
// no green anywhere in this file.

// ANSI colors. Teal is 24 bit #39C5BB (57, 197, 187). White and soft cyan
// carry the rest of the text. The selection bar is a teal background with
// black text.
export const TEAL = "\x1b[38;2;57;197;187m";
export const TEAL_BG = "\x1b[48;2;57;197;187m";
export const SOFT_CYAN = "\x1b[36m";
export const WHITE = "\x1b[37m";
export const DIM = "\x1b[2m";
export const BLACK = "\x1b[30m";
export const RESET = "\x1b[0m";

export const KEY_HINTS = "↑ ↓ Navigate | Enter Select | / Jump | Esc Back | q Quit";
export const KEY_HINTS_GRID = "← → ↑ ↓ Navigate | Enter Select | / Jump | Esc Back | q Quit";
export const PROMPT = "canta > ";

// Full terminal clear: clear the visible screen, clear the scrollback
// buffer, and move the cursor home. Without the scrollback clear,
// old screens stay reachable by scrolling up in the terminal.
export const CLEAR_SCREEN_FULL = "\x1b[2J\x1b[3J\x1b[H";

export function updateStatusText(status: UpdateStatusValue): string {
  if (status === "need-updates") return "Need Updates";
  if (status === "up-to-date") return "Up to date";
  return "Unknown";
}

export function divider(columns: number, color: boolean): string {
  const width = Math.max(10, columns);
  const line = "-".repeat(width);
  return color ? `${DIM}${TEAL}${line}${RESET}` : line;
}

// Word-wrap plain text to a terminal width. Long words with no spaces
// (like URLs) are broken mid-word, so no line ever runs past the
// width and through a divider line. Returns the lines, never an
// empty array.
export function wrapText(text: string, width: number): string[] {
  const max = Math.max(10, width);
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    if (paragraph.length === 0) {
      lines.push("");
      continue;
    }
    const words = paragraph.split(/\s+/).filter(Boolean);
    let current = "";
    for (const word of words) {
      if (current === "") {
        if (word.length <= max) {
          current = word;
        } else {
          for (let i = 0; i < word.length; i += max) lines.push(word.slice(i, i + max));
        }
        continue;
      }
      if (current.length + 1 + word.length <= max) {
        current += ` ${word}`;
        continue;
      }
      lines.push(current);
      current = "";
      if (word.length <= max) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += max) lines.push(word.slice(i, i + max));
      }
    }
    if (current !== "") lines.push(current);
  }
  return lines.length > 0 ? lines : [""];
}

export interface InfoData {
  version: string;
  modules: { total: number; wrappers: number; native: number };
  tools: { ready: number; total: number } | null;
  update: UpdateStatusValue;
}

export function infoLines(data: InfoData, color: boolean): string[] {
  const label = (text: string): string => (color ? `${SOFT_CYAN}${text}${RESET}` : text);
  const value = (text: string): string => (color ? `${WHITE}${text}${RESET}` : text);
  const tools =
    data.tools === null
      ? "not checked yet (run canta doctor)"
      : `${data.tools.ready}/${data.tools.total} ready`;
  return [
    `${label("Version:")} ${value(data.version)}`,
    `${label("Author:")} ${value("21xthSerenade")}`,
    `${label("Modules:")} ${value(`${data.modules.total} (${data.modules.wrappers} wrappers, ${data.modules.native} native)`)}`,
    `${label("External tools:")} ${value(tools)}`,
    `${label("Workspace:")} ${value("default")}`,
    `${label("Update:")} ${value(updateStatusText(data.update))}`,
  ];
}

// Full main menu header: banner, divider, info block, divider. The banner
// is picked by terminal width and centered. This header is shown only on
// the main menu, never in submenus and never while a module runs.
export function renderMainHeader(options: {
  version: string;
  modules: { total: number; wrappers: number; native: number };
  tools: { ready: number; total: number } | null;
  update: UpdateStatusValue;
  columns: number;
  color: boolean;
}): string {
  const { columns, color } = options;
  const art = selectBanner(columns);
  const artLines = art === PLAIN_BANNER ? [PLAIN_BANNER] : centerLines(art.split("\n"), columns);
  const banner = color ? artLines.map((line) => `${TEAL}${line}${RESET}`) : artLines;
  const info = infoLines(
    {
      version: options.version,
      modules: options.modules,
      tools: options.tools,
      update: options.update,
    },
    color,
  );
  return [
    ...banner,
    "",
    divider(columns, color),
    "",
    ...info,
    "",
    divider(columns, color),
  ].join("\n");
}

// The main menu lists every category in the framework, in the order
// they are defined in the core, then Help, Update, Settings, GUI,
// Install tools, Exit. The menu is scrollable, so all 22 categories
// fit any terminal height.
export function buildMainMenuItems(
  categories: { id: string; name: string; risk?: "high" }[],
): MenuItem[] {
  return [
    ...categories.map((category) => ({
      label: category.name,
      hint: category.risk === "high" ? "high risk" : undefined,
      value: category.id,
    })),
    { label: "Help" },
    { label: "Update" },
    { label: "Settings" },
    { label: "GUI" },
    { label: "Install tools" },
    { label: "Exit" },
  ];
}

// A category submenu lists the modules in that category. Its bottom item
// is always Back, never Exit.
export function buildSubmenuItems(
  modules: { manifest: { id: string; risk: string } }[],
): MenuItem[] {
  return [
    ...modules.map((module) => ({
      label: module.manifest.id,
      hint: module.manifest.risk === "info" ? undefined : module.manifest.risk,
    })),
    { label: "Back" },
  ];
}

export function helpScreen(version: string): string {
  return [
    `Cantarella Framework ${version}`,
    "",
    "Keys:",
    "  Up / Down arrows (or j / k)   Move the selection",
    "  Enter                          Open the selected item",
    "  Number keys                    Jump to an item",
    "  /                              Jump to a category, module, or command",
    "  Type at the prompt             Run a command (help, doctor, run ...)",
    "  Esc                            Go back (exits from the main menu)",
    "  q or Ctrl+C                    Quit",
    "",
    "Usage:",
    "  canta                          Open the interactive console",
    "  canta modules list             List installed modules",
    "  canta run <module> <target>    Run a module",
    "  canta doctor                   Check the local setup",
    "  canta install [tool...]      Install external tools",
    "  canta install --all          Install all missing tools",
    "  canta update tools           Update tools installed by canta",
    "  canta update core            Update Cantarella from npm",
    "  canta gui                      Open the local web GUI",
    "  canta help                     Show the full command help",
  ].join("\n");
}

// The exit screen: GoodBye art centered in the middle of the terminal,
// with a thanks line under it. The caller clears the screen before
// showing this and clears it again afterwards.
export function goodbyeScreen(columns: number, rows: number, color: boolean): string {
  const art = selectGoodbyeBanner(columns);
  const artLines = art === "GoodBye!" ? ["GoodBye!"] : centerLines(art.split("\n"), columns);
  const thanks = "Thanks for using Cantarella Framework.";
  const thanksLine =
    columns > thanks.length
      ? " ".repeat(Math.floor((columns - thanks.length) / 2)) + thanks
      : thanks;
  const body = color
    ? [...artLines.map((line) => `${TEAL}${line}${RESET}`), "", thanksLine]
    : [...artLines, "", thanksLine];
  const topPad = Math.max(0, Math.floor((rows - body.length) / 2));
  return [...Array<string>(topPad).fill(""), ...body].join("\n");
}

export { BANNER, COMPACT_BANNER, GOODBYE_BANNER, GOODBYE_COMPACT_BANNER };
export type { UiCache };
