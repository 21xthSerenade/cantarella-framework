import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const ports = String(request.options?.ports ?? "1-1000");
  const rate = String(request.options?.rate ?? 1000);
  const child = spawn("masscan", [target, `-p${ports}`, "--rate", rate], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Masscan failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const openPorts = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      const match = trimmed.match(/Discovered open port (\d+)\/(\w+) on (\S+)/);
      if (!match) continue;
      openPorts.push({ port: Number(match[1]), protocol: match[2], host: match[3] });
    }
    if (code !== 0 && !openPorts.length) {
      emit({ type: "error", message: `Masscan failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Masscan found ${openPorts.length} open ports on ${target}.`,
      data: { target, open_ports: openPorts.slice(0, 500) },
    });
    emit({ type: "done", summary: `Masscan finished: ${openPorts.length} open ports.` });
  });
});
