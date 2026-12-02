import net from "node:net";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = request.target;
  if (!target) {
    emit({ type: "error", message: "A target host is required." });
    process.exitCode = 1;
    return;
  }
  const ports = parsePorts(String(request.options?.ports ?? "22,80,443"));
  const timeout = Number(request.options?.timeout ?? 800);
  emit({ type: "progress", message: `Scanning ${ports.length} ports on ${target}.`, percent: 10 });
  const open = [];
  await Promise.all(
    ports.map(
      (port) =>
        new Promise((resolve) => {
          const socket = net.createConnection({ host: target, port });
          const finish = (isOpen) => {
            if (isOpen) open.push(port);
            socket.destroy();
            resolve();
          };
          socket.setTimeout(timeout);
          socket.once("connect", () => finish(true));
          socket.once("timeout", () => finish(false));
          socket.once("error", () => finish(false));
        }),
    ),
  );
  open.sort((a, b) => a - b);
  emit({
    type: "result",
    summary: open.length ? `Open ports on ${target}: ${open.join(", ")}.` : `No open ports found on ${target}.`,
    data: { target, open_ports: open, scanned_ports: ports.length },
  });
  emit({ type: "done", summary: `Port scan finished for ${target}: ${open.length} open.` });
});

function parsePorts(value) {
  const ports = new Set();
  for (const part of value.split(",")) {
    const range = part.trim().match(/^(\d+)-(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Math.min(Number(range[2]), start + 4095);
      for (let port = start; port <= end; port += 1) ports.add(port);
    } else if (/^\d+$/.test(part.trim())) {
      ports.add(Number(part.trim()));
    }
  }
  return [...ports].filter((port) => port >= 1 && port <= 65535).sort((a, b) => a - b);
}
