import { BLACK, KEY_HINTS, PROMPT, RESET, SOFT_CYAN, TEAL_BG, divider } from "./ui.js";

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

function headerText(header: string | (() => string)): string {
  return typeof header === "function" ? header() : header;
}

function render(
  items: MenuItem[],
  selected: number,
  header: string | (() => string),
  filter: string,
  searching: boolean,
  footer: string,
): void {
  const columns = process.stdout.columns ?? 80;
  const visible = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.label.toLowerCase().includes(filter.toLowerCase()));
  process.stdout.write("\x1b[2J\x1b[H");
  process.stdout.write(`${headerText(header)}\n\n`);
  visible.forEach(({ item, index }) => {
    const number = `${String(index + 1).padStart(2, " ")})`;
    const hint = item.hint ? `  [${item.hint}]` : "";
    const line = `${index === selected ? ">" : " "} ${number} ${item.label}${hint}`;
    if (index === selected) {
      process.stdout.write(`${TEAL_BG}${BLACK}${line.padEnd(columns)}${RESET}\n`);
    } else if (item.hint) {
      const plain = `${index === selected ? ">" : " "} ${number} ${item.label}`;
      process.stdout.write(`${plain}  ${SOFT_CYAN}[${item.hint}]${RESET}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
  });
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
  const footer = options.footer ?? KEY_HINTS;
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

    const draw = () => render(items, selected, header, filter, searching, footer);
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
      if (key === "\u001b[A" || key === "k") move(-1);
      else if (key === "\u001b[B" || key === "j") move(1);
      else if (/^[0-9]$/.test(key)) {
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
