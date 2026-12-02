import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("detect-secrets", ["scan", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `detect-secrets failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let report = null;
    try {
      report = JSON.parse(stdout);
    } catch {
      report = null;
    }
    const secrets = [];
    const results = report?.results && typeof report.results === "object" ? report.results : {};
    for (const [file, entries] of Object.entries(results)) {
      if (!Array.isArray(entries)) continue;
      for (const entry of entries) {
        secrets.push({ file, type: entry.type ?? "", line: entry.line_number ?? null });
      }
    }
    if (code !== 0 && !secrets.length && !report) {
      emit({ type: "error", message: `detect-secrets failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `detect-secrets found ${secrets.length} secrets in ${target}.`,
      data: { target, total: secrets.length, secrets: secrets.slice(0, 100) },
    });
    emit({ type: "done", summary: `detect-secrets finished: ${secrets.length} secrets.` });
  });
});
