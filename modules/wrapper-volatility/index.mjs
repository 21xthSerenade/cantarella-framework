import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const plugin = String(request.options?.plugin ?? "windows.info");
  const child = spawn("vol", ["-f", target, plugin], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Volatility failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const lines = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/^Volatility\b/i.test(trimmed)) continue;
      if (/^Progress:/i.test(trimmed)) continue;
      lines.push(trimmed);
    }
    if (code !== 0 && !lines.length) {
      emit({ type: "error", message: `Volatility failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Volatility ${plugin} returned ${lines.length} lines for ${target}.`,
      data: { target, plugin, lines: lines.slice(0, 100) },
    });
    emit({ type: "done", summary: `Volatility ${plugin} finished: ${lines.length} lines.` });
  });
});
