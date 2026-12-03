import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("rustscan", ["-a", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `RustScan failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const ports = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/Open\s+(\S+):(\d+)/);
      if (!match) continue;
      ports.push({ host: match[1], port: Number(match[2]) });
    }
    if (code !== 0 && !ports.length) {
      emit({ type: "error", message: `RustScan failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: ports.length ? `RustScan found ${ports.length} open ports on ${target}.` : `RustScan found no open ports on ${target}.`,
      data: { target, ports },
    });
    emit({ type: "done", summary: ports.length ? `RustScan finished: ${ports.length} open ports.` : "RustScan finished: no open ports." });
  });
});
