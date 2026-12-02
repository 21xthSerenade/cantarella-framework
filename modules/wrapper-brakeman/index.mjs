import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("brakeman", ["--format", "json", "--no-pager", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Brakeman failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let report = null;
    try {
      report = JSON.parse(stdout);
    } catch {
      report = null;
    }
    const warnings = [];
    const raw = Array.isArray(report?.warnings) ? report.warnings : [];
    for (const warning of raw) {
      warnings.push({ type: warning.warning_type ?? "", message: warning.message ?? "", file: warning.file ?? "", line: warning.line ?? null, confidence: warning.confidence ?? "" });
    }
    if (code !== 0 && !warnings.length && !report) {
      emit({ type: "error", message: `Brakeman failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const byConfidence = {};
    for (const warning of warnings) {
      byConfidence[warning.confidence] = (byConfidence[warning.confidence] ?? 0) + 1;
    }
    emit({
      type: "result",
      summary: `Brakeman found ${warnings.length} warnings in ${target}.`,
      data: { target, total: warnings.length, by_confidence: byConfidence, warnings: warnings.slice(0, 100) },
    });
    emit({ type: "done", summary: `Brakeman finished: ${warnings.length} warnings.` });
  });
});
