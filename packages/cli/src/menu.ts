import {
  BLACK,
  DIM,
  KEY_HINTS,
  KEY_HINTS_GRID,
  PROMPT,
  RESET,
  SOFT_CYAN,
  TEAL_BG,
  divider,
} from "./ui.js";

export interface MenuItem {
  label: string;
  hint?: string;
  value?: string;
}

export interface MenuOptions {
  footer?: string;
}

// Choice codes: a selected index, -1 for quit (q or Ctrl+C), -2 for back (Esc).
export const MENU_QUIT = -1;
export const MENU_BACK = -2;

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

function headerText(header: string | (() => string)): string {
  return typeof header === "function" ? header() : header;
}

function renderCell(item: MenuItem, index: number, selected: boolean, width: number): string {
  const text = menuCellText(item, index, selected).padEnd(width);
  if (selected) return `${TEAL_BG}${BLACK}${text}${RESET}`;
  return text;
}

function render(
  items: MenuItem[],
  selected: number,
  header: string | (() => string),
  filter: string,
  searching: boolean,
  footerOpt: string | undefined,
): void {
  const columns = process.stdout.columns ?? 80;
  const rows = process.stdout.rows ?? 24;
  const visible = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.label.toLowerCase().includes(filter.toLowerCase()));
  const headerLines = headerText(header).split("\n").length;
  const layout = computeMenuLayout({
    columns,
    rows,
    headerLines,
    items: visible.map(({ item }) => item),
  });
  const footer = footerOpt ?? (layout.mode === "two-column" ? KEY_HINTS_GRID : KEY_HINTS);
  process.stdout.write("\x1b[2J\x1b[H");
  process.stdout.write(`${headerText(header)}\n\n`);
  if (layout.mode === "two-column") {
    const colHeight = Math.ceil(visible.length / 2);
    for (let row = 0; row < colHeight; row += 1) {
      const left = visible[row];
      const right = visible[row + colHeight];
      const leftText = left
        ? renderCell(left.item, left.index, left.index === selected, layout.columnWidth)
        : " ".repeat(layout.columnWidth);
      const rightText =
        right !== undefined
          ? renderCell(right.item, right.index, right.index === selected, layout.columnWidth)
          : "";
      process.stdout.write(`${leftText}${" ".repeat(COLUMN_GAP)}${rightText}\n`);
    }
  } else {
    const maxRows = visibleMenuRows(rows, headerLines);
    const selectedPosition = Math.max(
      0,
      visible.findIndex(({ index }) => index === selected),
    );
    const window = computeMenuWindow(visible.length, selectedPosition, maxRows);
    if (window.hasAbove) process.stdout.write(`${DIM}  ▲ more above${RESET}\n`);
    visible.slice(window.start, window.end).forEach(({ item, index }) => {
      const line = menuCellText(item, index, index === selected);
      if (index === selected) {
        process.stdout.write(`${TEAL_BG}${BLACK}${line.padEnd(columns)}${RESET}\n`);
      } else if (item.hint) {
        const plain = menuCellText(item, index, false).replace(
          `  [${item.hint}]`,
          `  ${SOFT_CYAN}[${item.hint}]${RESET}`,
        );
        process.stdout.write(`${plain}\n`);
      } else {
        process.stdout.write(`${line}\n`);
      }
    });
    if (window.hasBelow) process.stdout.write(`${DIM}  ▼ more below${RESET}\n`);
  }
  process.stdout.write(`\n${divider(columns, true)}\n`);
  const prompt = searching ? `${PROMPT}/${filter}` : PROMPT;
  process.stdout.write(`${prompt}\n`);
  process.stdout.write(`${divider(columns, true)}\n`);
  process.stdout.write(`${SOFT_CYAN}${footer}${RESET}\n`);
}

export async function chooseFromMenu(
  items: MenuItem[],
  header: string | (() => string),
  options: MenuOptions = {},
): Promise<number> {
  const footerOpt = options.footer;
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    process.stdout.write(`${headerText(header)}\n\n`);
    items.forEach((item, index) => {
      const hint = item.hint ? `  [${item.hint}]` : "";
      process.stdout.write(` ${String(index + 1).padStart(2, " ")}) ${item.label}${hint}\n`);
    });
    return MENU_QUIT;
  }

  return new Promise((resolve) => {
    let selected = 0;
    let filter = "";
    let numberBuffer = "";
    let searching = false;

    const visibleIndexes = () =>
      items
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => item.label.toLowerCase().includes(filter.toLowerCase()))
        .map(({ index }) => index);

    const layoutNow = () => {
      const columns = process.stdout.columns ?? 80;
      const rows = process.stdout.rows ?? 24;
      const headerLines = headerText(header).split("\n").length;
      return computeMenuLayout({
        columns,
        rows,
        headerLines,
        items: visibleIndexes().map((index) => items[index]),
      });
    };

    const draw = () => render(items, selected, header, filter, searching, footerOpt);
    const cleanup = () => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener("data", onData);
      process.stdout.removeListener("resize", onResize);
    };
    const finish = (value: number) => {
      cleanup();
      process.stdout.write("\n");
      resolve(value);
    };
    const onResize = () => draw();
    const move = (delta: number) => {
      const visible = visibleIndexes();
      if (visible.length === 0) return;
      const current = visible.indexOf(selected);
      const next = (current + delta + visible.length) % visible.length;
      selected = visible[next];
    };
    const moveGrid = (key: "up" | "down" | "left" | "right") => {
      const visible = visibleIndexes();
      if (visible.length === 0) return;
      const current = visible.indexOf(selected);
      const next = gridMove(current < 0 ? 0 : current, key, visible.length);
      selected = visible[next];
    };

    const onData = (data: Buffer) => {
      const raw = data.toString("utf8");
      const keys = raw.match(/\u001b\[[A-D]|[\s\S]/g) ?? [];
      for (const key of keys) {
        if (handleKey(key)) return;
      }
      draw();
    };

    const handleKey = (key: string): boolean => {
      if (key === "\u0003") { finish(MENU_QUIT); return true; }
      if (searching) {
        if (key === "\r" || key === "\n") searching = false;
        else if (key === "\u001b") {
          searching = false;
          filter = "";
        } else if (key === "\u007f") filter = filter.slice(0, -1);
        else if (key.length === 1 && key >= " ") filter += key;
        const visible = visibleIndexes();
        if (visible.length > 0 && !visible.includes(selected)) selected = visible[0];
        return false;
      }
      if (key === "q") { finish(MENU_QUIT); return true; }
      if (key === "\u001b") { finish(MENU_BACK); return true; }
      if (key === "/") {
        searching = true;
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
        finish(selected);
        return true;
      }
      return false;
    };

    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on("data", onData);
    process.stdout.on("resize", onResize);
    draw();
  });
}
