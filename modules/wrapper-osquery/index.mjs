import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("osqueryi", ["--json", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `osquery failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let rows = null;
    try {
      rows = JSON.parse(stdout);
    } catch {
      rows = null;
    }
    if (code !== 0 && !Array.isArray(rows)) {
      emit({ type: "error", message: `osquery failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    if (!Array.isArray(rows)) rows = [];
    emit({
      type: "result",
      summary: `osquery returned ${rows.length} rows.`,
      data: { query: target, rows: rows.length, results: rows.slice(0, 50) },
    });
    emit({ type: "done", summary: `osquery finished: ${rows.length} rows.` });
  });
});
