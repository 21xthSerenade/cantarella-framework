import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("docker-bench-security", [], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Docker Bench failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const warnings = [];
    let passes = 0;
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/\[WARN\]/.test(trimmed)) warnings.push(trimmed);
      else if (/\[PASS\]/.test(trimmed)) passes += 1;
    }
    if (code !== 0 && !warnings.length && !plain.trim()) {
      emit({ type: "error", message: `Docker Bench failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Docker Bench found ${warnings.length} warnings and ${passes} passes.`,
      data: { target, warnings: warnings.slice(0, 100), passes },
    });
    emit({ type: "done", summary: `Docker Bench finished: ${warnings.length} warnings.` });
  });
});
