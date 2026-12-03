import {
  BLACK,
  CLEAR_SCREEN_FULL,
  DIM,
  KEY_HINTS,
  KEY_HINTS_GRID,
  PROMPT,
  RESET,
  SOFT_CYAN,
  TEAL,
  TEAL_BG,
  divider,
} from "./ui.js";

export interface MenuItem {
  label: string;
  hint?: string;
  value?: string;
}

export interface PaletteEntry {
  kind: "category" | "module" | "command";
  label: string;
  detail?: string;
  hint?: string;
  id?: string;
}

export type MenuResult =
  | { kind: "index"; index: number }
  | { kind: "quit" }
  | { kind: "back" }
  | { kind: "interrupt" }
  | { kind: "palette"; entry: PaletteEntry };

export interface MenuOptions {
  footer?: string;
  palette?: PaletteEntry[];
  onCommand?: (command: string) => Promise<boolean>;
  // What Ctrl+C does while this menu is open. The default "quit" ends
  // the console. "interrupt" finishes with an interrupt result instead,
  // so the caller can stop just one thing (like the GUI server) and
  // return to the menu.
  ctrlC?: "quit" | "interrupt";
}

export interface MenuWindow {
  start: number;
  end: number;
  hasAbove: boolean;
  hasBelow: boolean;
}

export type MenuMode = "two-column" | "scroll";

export interface MenuLayout {
  mode: MenuMode;
  columns: 1 | 2;
  columnWidth: number;
  menuRows: number;
}

// How many menu rows fit under the header on this terminal. The header,
// a blank line, and the prompt and footer block take the rest. At least
// 3 rows are always shown, even on a very short terminal.
export function visibleMenuRows(rows: number, headerLines: number): number {
  return Math.max(3, rows - headerLines - 6);
}

// Pick the slice of the list to show so the selected row stays visible,
// with room for "more above" and "more below" indicators when the list
// is taller than the screen.
export function computeMenuWindow(total: number, selected: number, maxRows: number): MenuWindow {
  if (total <= maxRows) return { start: 0, end: total, hasAbove: false, hasBelow: false };
  const inner = Math.max(1, maxRows - 2);
  let start = Math.min(Math.max(0, selected - Math.floor(inner / 2)), total - inner);
  let end = start + inner;
  let hasAbove = start > 0;
  let hasBelow = end < total;
  if (!hasAbove) end = Math.min(total, start + maxRows - 1);
  if (!hasBelow) start = Math.max(0, total - (maxRows - 1));
  hasAbove = start > 0;
  hasBelow = end < total;
  return { start, end, hasAbove, hasBelow };
}

// Plain text of one menu cell, without colors: ">  1) Label  [hint]".
export function menuCellText(item: MenuItem, index: number, selected: boolean): string {
  const number = `${String(index + 1).padStart(2, " ")})`;
  const hint = item.hint ? `  [${item.hint}]` : "";
  return `${selected ? ">" : " "} ${number} ${item.label}${hint}`;
}

// Width of one column: the widest cell plus a little breathing room.
// Computed from the real labels, never a fixed number.
export function menuColumnWidth(items: MenuItem[]): number {
  let width = 0;
  items.forEach((item, index) => {
    width = Math.max(width, menuCellText(item, index, true).length);
  });
  return width + 2;
}

const COLUMN_GAP = 4;

// Adaptive layout, computed from the real terminal size. Two columns
// only when the terminal is wide enough for two columns and tall enough
// to show every row without scrolling. Otherwise a single scrollable
// column is used.
export function computeMenuLayout(options: {
  columns: number;
  rows: number;
  headerLines: number;
  items: MenuItem[];
}): MenuLayout {
  const { columns, rows, headerLines, items } = options;
  const columnWidth = menuColumnWidth(items);
  const menuRows = Math.ceil(items.length / 2);
  const totalRows = menuRows + headerLines + 6;
  if (
    items.length > 1 &&
    columns >= 2 * columnWidth + COLUMN_GAP &&
    rows >= totalRows
  ) {
    return { mode: "two-column", columns: 2, columnWidth, menuRows };
  }
  return { mode: "scroll", columns: 1, columnWidth, menuRows: items.length };
}

// Grid navigation for two-column mode. Items fill the first column top
// to bottom, then the second column. Up and down wrap inside a column,
// left and right switch columns on the same row.
export function gridMove(
  selected: number,
  key: "up" | "down" | "left" | "right",
  total: number,
): number {
  if (total <= 0) return selected;
  const colHeight = Math.ceil(total / 2);
  const col = selected >= colHeight ? 1 : 0;
  const row = selected - col * colHeight;
  const heightOf = (c: number) => (c === 0 ? colHeight : total - colHeight);
  if (key === "up") {
    const height = heightOf(col);
    return col * colHeight + ((row - 1 + height) % height);
  }
  if (key === "down") {
    const height = heightOf(col);
    return col * colHeight + ((row + 1) % height);
  }
  const other = 1 - col;
  const newRow = Math.min(row, heightOf(other) - 1);
  return other * colHeight + newRow;
}

// Debounce helper for resize bursts: rapid calls collapse into one call
// after the quiet period. The caller guards the callback with its own
// active flag so a pending call never runs after the menu closed.
export function debounce(fn: () => void, ms: number): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return () => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn();
    }, ms);
  };
}

// The prompt command line: split "run web/nuclei example.com" into a
// command name and its arguments. Returns null for empty input.
export interface ParsedPromptCommand {
  name: string;
  args: string[];
}

export function parsePromptCommand(text: string): ParsedPromptCommand | null {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  return { name: parts[0].toLowerCase(), args: parts.slice(1) };
}

export const PROMPT_COMMANDS = [
  "help",
  "doctor",
  "modules",
  "run",
  "update",
  "gui",
  "install",
  "pkg",
  "settings",
  "exit",
  "quit",
];

export function isKnownPromptCommand(name: string): boolean {
  return PROMPT_COMMANDS.includes(name.toLowerCase());
}

// Command palette entries: every category, every module, and the
// commands. The caller builds them once; filtering is pure.
export const PALETTE_COMMANDS: PaletteEntry[] = [
  { kind: "command", label: "help", detail: "Show keybindings and usage", id: "help" },
  { kind: "command", label: "doctor", detail: "Check the local setup", id: "doctor" },
  { kind: "command", label: "update", detail: "Check for framework updates", id: "update" },
  { kind: "command", label: "settings", detail: "Show workspace and cache info", id: "settings" },
  { kind: "command", label: "gui", detail: "Open the local web GUI", id: "gui" },
  { kind: "command", label: "install", detail: "Install external tools", id: "install" },
  { kind: "command", label: "modules list", detail: "List installed modules", id: "modules list" },
  { kind: "command", label: "exit", detail: "Exit the console", id: "exit" },
];

export function buildPaletteEntries(
  categories: { id: string; name: string }[],
  modules: { manifest: { id: string; category: string; description: string; risk: string } }[],
): PaletteEntry[] {
  const counts = new Map<string, number>();
  for (const module of modules) {
    counts.set(module.manifest.category, (counts.get(module.manifest.category) ?? 0) + 1);
  }
  return [
    ...categories.map((category) => ({
      kind: "category" as const,
      label: category.name,
      detail: `${counts.get(category.id) ?? 0} modules`,
      id: category.id,
    })),
    ...modules.map((module) => ({
      kind: "module" as const,
      label: module.manifest.id,
      detail: module.manifest.description,
      hint: module.manifest.risk === "info" ? undefined : module.manifest.risk,
      id: module.manifest.id,
    })),
    ...PALETTE_COMMANDS,
  ];
}

export function filterPaletteEntries(entries: PaletteEntry[], filter: string): PaletteEntry[] {
  const needle = filter.trim().toLowerCase();
  if (needle === "") return entries;
  return entries.filter(
    (entry) =>
      entry.label.toLowerCase().includes(needle) ||
      (entry.detail ?? "").toLowerCase().includes(needle),
  );
}

export interface PaletteRow {
  kind: "header" | "entry" | "more";
  text: string;
  entry?: PaletteEntry;
  selected?: boolean;
}

// Display rows for the palette popup: group headers (Categories,
// Modules, Commands), the matching entries in order, and a "N more"
// row when the list is capped. At most maxRows entries are shown.
// The window scrolls so the selected entry stays visible: it is
// centered on the selection when possible, clamped to the list ends.
// A "N more above" row marks entries hidden above the window.
export function paletteRows(
  filtered: PaletteEntry[],
  selected: number,
  maxRows = 10,
): PaletteRow[] {
  const rows: PaletteRow[] = [];
  const total = filtered.length;
  if (total === 0) return rows;
  const safeSelected = Math.min(Math.max(0, selected), total - 1);
  const start = Math.min(
    Math.max(0, safeSelected - Math.floor(maxRows / 2)),
    Math.max(0, total - maxRows),
  );
  const end = Math.min(total, start + maxRows);
  if (start > 0) {
    rows.push({ kind: "more", text: `▲ ${start} more above` });
  }
  let lastKind = "";
  for (let i = start; i < end; i += 1) {
    const entry = filtered[i];
    if (entry.kind !== lastKind) {
      rows.push({
        kind: "header",
        text:
          entry.kind === "category" ? "Categories" : entry.kind === "module" ? "Modules" : "Commands",
      });
      lastKind = entry.kind;
    }
    rows.push({ kind: "entry", text: entry.label, entry, selected: i === safeSelected });
  }
  if (end < total) {
    rows.push({ kind: "more", text: `${total - end} more` });
  }
  return rows;
}

// A redraw hook for background work: the background doctor refreshes
// the header when its result lands by asking the active menu, if any,
// to draw again. A no-op when no menu is open.
let activeRedraw: (() => void) | null = null;

export function requestMenuRedraw(): void {
  activeRedraw?.();
}

function headerText(header: string | (() => string)): string {
  return typeof header === "function" ? header() : header;
}

function renderCell(item: MenuItem, index: number, selected: boolean, width: number): string {
  const text = menuCellText(item, index, selected).padEnd(width);
  if (selected) return `${TEAL_BG}${BLACK}${text}${RESET}`;
  return text;
}

function visibleLength(text: string): number {
  return text.replace(/\x1b\[[0-9;]*m/g, "").length;
}

// Truncate styled text to a visible width without cutting an escape
// sequence in half. Escape sequences pass through and do not count.
function truncateAnsi(text: string, maxVisible: number): string {
  let visible = 0;
  let i = 0;
  let out = "";
  while (i < text.length && visible < maxVisible) {
    if (text[i] === "\x1b" && text[i + 1] === "[") {
      const end = text.indexOf("m", i);
      if (end === -1) break;
      out += text.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    out += text[i];
    visible += 1;
    i += 1;
  }
  return out;
}

function padAnsi(text: string, width: number): string {
  const visible = visibleLength(text);
  if (visible >= width) return truncateAnsi(text, width);
  return text + " ".repeat(width - visible);
}

// Palette popup box lines: the bordered box around the palette rows,
// without cursor positioning. The caller places each line with a
// cursor move. Every line ends with a reset so a style cut short by
// truncation can never leak into the next line: a long module
// description truncated inside its dim span used to turn every
// following label gray.
export function paletteBoxLines(display: PaletteRow[], columns: number, filter: string): string[] {
  const width = Math.max(20, Math.min(columns - 4, 72));
  const inner = width - 2;
  const hint = "↑↓ select | Enter jump | Esc close";
  // Close any style left open by truncation: padAnsi can cut a styled
  // span before its reset, so every box line is reset explicitly. A
  // second reset when the text already ended with one is harmless.
  const boxLine = (text: string): string => `│${padAnsi(text, inner)}${RESET}│`;
  const filterShown =
    filter.length > inner - 4 ? filter.slice(-(inner - 4)) : filter;
  const lines: string[] = [];
  lines.push(`┌${"─".repeat(inner)}┐`);
  lines.push(boxLine(` ${TEAL}Jump to${RESET}`));
  lines.push(boxLine(` / ${filterShown}`));
  display.forEach((row) => {
    if (row.kind === "header" || row.kind === "more") {
      lines.push(boxLine(` ${DIM}${row.text}${RESET}`));
    } else if (row.selected) {
      const detail = row.entry?.detail ? `  ${row.entry.detail}` : "";
      const hintText = row.entry?.hint ? ` [${row.entry.hint}]` : "";
      const plain = ` ${row.text}${detail}${hintText}`;
      const shown = plain.length > inner ? plain.slice(0, inner) : plain.padEnd(inner);
      lines.push(`│${TEAL_BG}${BLACK}${shown}${RESET}│`);
    } else {
      const detail = row.entry?.detail ? `  ${DIM}${row.entry.detail}${RESET}` : "";
      const hintText = row.entry?.hint ? ` ${SOFT_CYAN}[${row.entry.hint}]${RESET}` : "";
      lines.push(boxLine(` ${row.text}${detail}${hintText}`));
    }
  });
  lines.push(boxLine(` ${DIM}${hint}${RESET}`));
  lines.push(`└${"─".repeat(inner)}┘`);
  return lines;
}

interface RenderState {
  items: MenuItem[];
  selected: number;
  header: string | (() => string);
  typing: boolean;
  commandBuffer: string;
  paletteOpen: boolean;
  paletteFilter: string;
  paletteSelected: number;
  paletteEntries: PaletteEntry[];
  footerOpt: string | undefined;
}

function render(state: RenderState): void {
  const columns = process.stdout.columns ?? 80;
  const rows = process.stdout.rows ?? 24;
  const headerLines = headerText(state.header).split("\n").length;
  const layout = computeMenuLayout({
    columns,
    rows,
    headerLines,
    items: state.items,
  });
  const footer = state.footerOpt ?? (layout.mode === "two-column" ? KEY_HINTS_GRID : KEY_HINTS);
  const out: string[] = [];
  out.push(CLEAR_SCREEN_FULL);
  out.push(`${headerText(state.header)}\n\n`);
  let menuLines = 0;
  if (layout.mode === "two-column") {
    const colHeight = Math.ceil(state.items.length / 2);
    menuLines = colHeight;
    for (let row = 0; row < colHeight; row += 1) {
      const left = state.items[row];
      const right = state.items[row + colHeight];
      const leftText = left
        ? renderCell(left, row, row === state.selected, layout.columnWidth)
        : " ".repeat(layout.columnWidth);
      const rightText =
        right !== undefined
          ? renderCell(right, row + colHeight, row + colHeight === state.selected, layout.columnWidth)
          : "";
      out.push(`${leftText}${" ".repeat(COLUMN_GAP)}${rightText}\n`);
    }
  } else {
    const maxRows = visibleMenuRows(rows, headerLines);
    const window = computeMenuWindow(state.items.length, state.selected, maxRows);
    if (window.hasAbove) {
      out.push(`${DIM}  ▲ more above${RESET}\n`);
      menuLines += 1;
    }
    state.items.slice(window.start, window.end).forEach((item, offset) => {
      const index = window.start + offset;
      const line = menuCellText(item, index, index === state.selected);
      if (index === state.selected) {
        out.push(`${TEAL_BG}${BLACK}${line.padEnd(columns)}${RESET}\n`);
      } else if (item.hint) {
        const plain = menuCellText(item, index, false).replace(
          `  [${item.hint}]`,
          `  ${SOFT_CYAN}[${item.hint}]${RESET}`,
        );
        out.push(`${plain}\n`);
      } else {
        out.push(`${line}\n`);
      }
    });
    menuLines += window.end - window.start;
    if (window.hasBelow) {
      out.push(`${DIM}  ▼ more below${RESET}\n`);
      menuLines += 1;
    }
  }
  out.push(`\n${divider(columns, true)}\n`);
  const prompt = state.typing ? `${PROMPT}${state.commandBuffer}` : PROMPT;
  out.push(`${prompt}\n`);
  out.push(`${divider(columns, true)}\n`);
  out.push(`${SOFT_CYAN}${footer}${RESET}\n`);
  const promptRow = headerLines + menuLines + 4;
  const promptCol = PROMPT.length + (state.typing ? state.commandBuffer.length : 0) + 1;

  if (state.paletteOpen) {
    const filtered = filterPaletteEntries(state.paletteEntries, state.paletteFilter);
    const display = paletteRows(filtered, state.paletteSelected);
    const width = Math.max(20, Math.min(columns - 4, 72));
    const inner = width - 2;
    const height = display.length + 5;
    const top = Math.max(1, Math.floor((rows - height) / 2) + 1);
    const left = Math.max(1, Math.floor((columns - width) / 2) + 1);
    const move = (row: number, col: number): string => `\x1b[${row};${col}H`;
    const filterShown =
      state.paletteFilter.length > inner - 4
        ? state.paletteFilter.slice(-(inner - 4))
        : state.paletteFilter;
    const lines: string[] = [];
    paletteBoxLines(display, columns, state.paletteFilter).forEach((line, i) => {
      lines.push(`${move(top + i, left)}${line}`);
    });
    out.push(lines.join(""));
    out.push(move(top + 2, left + 4 + filterShown.length));
  } else if (promptRow <= rows) {
    out.push(`\x1b[${promptRow};${promptCol}H`);
  }
  process.stdout.write(out.join(""));
}

export async function chooseFromMenu(
  items: MenuItem[],
  header: string | (() => string),
  options: MenuOptions = {},
): Promise<MenuResult> {
  const footerOpt = options.footer;
  const paletteEntries = options.palette ?? [];
  const onCommand = options.onCommand;
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    process.stdout.write(`${headerText(header)}\n\n`);
    items.forEach((item, index) => {
      const hint = item.hint ? `  [${item.hint}]` : "";
      process.stdout.write(` ${String(index + 1).padStart(2, " ")}) ${item.label}${hint}\n`);
    });
    return { kind: "quit" };
  }

  return new Promise((resolve) => {
    let selected = 0;
    let numberBuffer = "";
    let typing = false;
    let commandBuffer = "";
    let paletteOpen = false;
    let paletteFilter = "";
    let paletteSelected = 0;
    let active = false;

    const layoutNow = () => {
      const columns = process.stdout.columns ?? 80;
      const rows = process.stdout.rows ?? 24;
      const headerLines = headerText(header).split("\n").length;
      return computeMenuLayout({ columns, rows, headerLines, items });
    };

    const draw = () => {
      if (!active) return;
      render({
        items,
        selected,
        header,
        typing,
        commandBuffer,
        paletteOpen,
        paletteFilter,
        paletteSelected,
        paletteEntries,
        footerOpt,
      });
    };
    const setup = () => {
      active = true;
      activeRedraw = draw;
      process.stdin.setRawMode(true);
      process.stdin.resume();
      process.stdin.on("data", onData);
      process.stdout.on("resize", onResize);
    };
    const teardown = () => {
      active = false;
      activeRedraw = null;
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener("data", onData);
      process.stdout.removeListener("resize", onResize);
    };
    const finish = (value: MenuResult) => {
      teardown();
      process.stdout.write("\n");
      resolve(value);
    };
    const debouncedResize = debounce(() => draw(), 100);
    const onResize = () => debouncedResize();
    const move = (delta: number) => {
      if (items.length === 0) return;
      selected = (selected + delta + items.length) % items.length;
    };
    const moveGrid = (key: "up" | "down" | "left" | "right") => {
      if (items.length === 0) return;
      selected = gridMove(selected, key, items.length);
    };

    const runCommand = async (command: string) => {
      if (!onCommand) return;
      teardown();
      let quit = false;
      try {
        quit = await onCommand(command);
      } catch {
        quit = false;
      }
      if (quit) {
        finish({ kind: "quit" });
        return;
      }
      typing = false;
      commandBuffer = "";
      setup();
      draw();
    };

    const handlePaletteKey = (key: string): boolean => {
      const filtered = filterPaletteEntries(paletteEntries, paletteFilter);
      if (key === "\r" || key === "\n") {
        const entry = filtered[paletteSelected];
        paletteOpen = false;
        paletteFilter = "";
        paletteSelected = 0;
        if (entry) {
          finish({ kind: "palette", entry });
          return true;
        }
        return false;
      }
      if (key === "\u001b") {
        paletteOpen = false;
        paletteFilter = "";
        paletteSelected = 0;
        return false;
      }
      if (key === "\u007f") {
        paletteFilter = paletteFilter.slice(0, -1);
        paletteSelected = 0;
        return false;
      }
      if (key === "\u001b[A" || key === "k") {
        if (filtered.length > 0) {
          paletteSelected = (paletteSelected - 1 + filtered.length) % filtered.length;
        }
        return false;
      }
      if (key === "\u001b[B" || key === "j") {
        if (filtered.length > 0) {
          paletteSelected = (paletteSelected + 1) % filtered.length;
        }
        return false;
      }
      if (key.length === 1 && key >= " ") {
        paletteFilter += key;
        paletteSelected = 0;
        return false;
      }
      return false;
    };

    const handleTypingKey = (key: string): boolean => {
      if (key === "\r" || key === "\n") {
        const command = commandBuffer;
        commandBuffer = "";
        typing = false;
        if (onCommand && command.trim() !== "") {
          void runCommand(command);
          return true;
        }
        return false;
      }
      if (key === "\u001b") {
        typing = false;
        commandBuffer = "";
        return false;
      }
      if (key === "\u007f") {
        commandBuffer = commandBuffer.slice(0, -1);
        return false;
      }
      if (key.length === 1 && key >= " ") {
        commandBuffer += key;
        return false;
      }
      return false;
    };

    const handleKey = (key: string): boolean => {
      if (key === "\u0003") {
        if (options.ctrlC === "interrupt") {
          finish({ kind: "interrupt" });
        } else {
          finish({ kind: "quit" });
        }
        return true;
      }
      if (paletteOpen) return handlePaletteKey(key);
      if (typing) return handleTypingKey(key);
      if (key === "q") {
        finish({ kind: "quit" });
        return true;
      }
      if (key === "\u001b") {
        finish({ kind: "back" });
        return true;
      }
      if (key === "/") {
        if (paletteEntries.length > 0) {
          paletteOpen = true;
          paletteFilter = "";
          paletteSelected = 0;
        }
        return false;
      }
      const twoColumn = layoutNow().mode === "two-column";
      if (key === "\u001b[A" || key === "k") {
        if (twoColumn) moveGrid("up");
        else move(-1);
      } else if (key === "\u001b[B" || key === "j") {
        if (twoColumn) moveGrid("down");
        else move(1);
      } else if (key === "\u001b[C") {
        if (twoColumn) moveGrid("right");
      } else if (key === "\u001b[D") {
        if (twoColumn) moveGrid("left");
      } else if (/^[0-9]$/.test(key)) {
        numberBuffer += key;
        const value = Number(numberBuffer);
        if (value >= 1 && value <= items.length) selected = value - 1;
        if (numberBuffer.length >= 2) numberBuffer = "";
      } else if (key === "\r" || key === "\n") {
        finish({ kind: "index", index: selected });
        return true;
      } else if (key.length === 1 && key >= " " && onCommand) {
        typing = true;
        commandBuffer = key;
      }
      return false;
    };

    const onData = (data: Buffer) => {
      const raw = data.toString("utf8");
      const keys = raw.match(/\u001b\[[A-D]|[\s\S]/g) ?? [];
      for (const key of keys) {
        if (handleKey(key)) return;
      }
      draw();
    };

    setup();
    draw();
  });
}
