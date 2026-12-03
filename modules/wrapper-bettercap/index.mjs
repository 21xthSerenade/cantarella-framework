import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("bettercap", ["-eval", "net.probe on; sleep 2; net.show; q"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Bettercap failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const hosts = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/(\d{1,3}(\.\d{1,3}){3})\s+([0-9a-fA-F]{2}(:[0-9a-fA-F]{2}){5})/);
      if (!match) continue;
      hosts.push({ ip: match[1], mac: match[3] });
    }
    if (code !== 0 && !hosts.length && !plain.trim()) {
      emit({ type: "error", message: `Bettercap failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Bettercap found ${hosts.length} hosts on the network.`,
      data: { target, hosts: hosts.slice(0, 100) },
    });
    emit({ type: "done", summary: `Bettercap finished: ${hosts.length} hosts.` });
  });
});
