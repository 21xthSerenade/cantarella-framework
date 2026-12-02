import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("rkhunter", ["--check", "--skip-keypress"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `rkhunter failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const warnings = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/Warning/i.test(trimmed)) warnings.push(trimmed);
    }
    if (code !== 0 && !warnings.length && !plain.trim()) {
      emit({ type: "error", message: `rkhunter failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: warnings.length ? `rkhunter found ${warnings.length} warnings.` : "rkhunter found no warnings.",
      data: { target, warnings: warnings.slice(0, 100) },
    });
    emit({ type: "done", summary: warnings.length ? `rkhunter finished: ${warnings.length} warnings.` : "rkhunter finished: clean." });
  });
});
