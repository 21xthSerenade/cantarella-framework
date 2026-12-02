import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("gosec", ["-fmt", "json", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `gosec failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let report = null;
    try {
      report = JSON.parse(stdout);
    } catch {
      report = null;
    }
    const issues = [];
    const raw = Array.isArray(report?.Issues) ? report.Issues : [];
    for (const issue of raw) {
      issues.push({ rule: issue.rule_id ?? "", severity: issue.severity ?? "unknown", confidence: issue.confidence ?? "", details: issue.details ?? "", file: issue.file ?? "", line: issue.line ?? null });
    }
    if (code !== 0 && !issues.length && !report) {
      emit({ type: "error", message: `gosec failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const bySeverity = {};
    for (const issue of issues) {
      bySeverity[issue.severity] = (bySeverity[issue.severity] ?? 0) + 1;
    }
    emit({
      type: "result",
      summary: `gosec found ${issues.length} issues in ${target}.`,
      data: { target, total: issues.length, by_severity: bySeverity, issues: issues.slice(0, 100) },
    });
    emit({ type: "done", summary: `gosec finished: ${issues.length} issues.` });
  });
});
