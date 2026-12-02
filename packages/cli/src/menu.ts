export interface MenuItem {
  label: string;
  hint?: string;
}

function render(items: MenuItem[], selected: number, header: string, filter: string): void {
  const visible = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.label.toLowerCase().includes(filter.toLowerCase()));
  process.stdout.write("\x1b[2J\x1b[H");
  process.stdout.write(`${header}\n\n`);
  if (filter) process.stdout.write(`Search: ${filter}\n\n`);
  visible.forEach(({ item, index }, position) => {
    const marker = index === selected ? ">" : " ";
    const number = String(index + 1).padStart(2, " ");
    const hint = item.hint ? `  [${item.hint}]` : "";
    process.stdout.write(`${marker} ${number}  ${item.label}${hint}\n`);
    void position;
  });
  process.stdout.write("\nUse number keys or arrow keys, then Enter. Press / to search, q to exit.\n");
}

export async function chooseFromMenu(items: MenuItem[], header: string): Promise<number> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    process.stdout.write(`${header}\n\n`);
    items.forEach((item, index) => {
      const hint = item.hint ? `  [${item.hint}]` : "";
      process.stdout.write(` ${String(index + 1).padStart(2, " ")}  ${item.label}${hint}\n`);
    });
    return -1;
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

    const draw = () => render(items, selected, header, filter);
    const cleanup = () => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener("data", onData);
    };
    const finish = (value: number) => {
      cleanup();
      process.stdout.write("\n");
      resolve(value);
    };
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
      if (key === "\u0003") { finish(-1); return true; }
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
      if (key === "q") { finish(-1); return true; }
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
    draw();
  });
}
