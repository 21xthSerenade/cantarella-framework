import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("arp-scan", [target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `arp-scan failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const hosts = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/^(\d+\.\d+\.\d+\.\d+)\t([0-9a-fA-F:]+)\t(.*)$/);
      if (!match) continue;
      hosts.push({ ip: match[1], mac: match[2], vendor: match[3].trim() });
    }
    if (code !== 0 && !hosts.length) {
      emit({ type: "error", message: `arp-scan failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `arp-scan found ${hosts.length} live hosts on ${target}.`,
      data: { target, hosts: hosts.slice(0, 200) },
    });
    emit({ type: "done", summary: `arp-scan finished: ${hosts.length} hosts.` });
  });
});
