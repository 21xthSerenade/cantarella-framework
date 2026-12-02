import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("bandit", ["-r", target, "-f", "json"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Bandit failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let report = null;
    try {
      report = JSON.parse(stdout);
    } catch {
      report = null;
    }
    const findings = [];
    if (report && Array.isArray(report.results)) {
      for (const result of report.results) {
        findings.push({
          test_id: result.test_id ?? "",
          test_name: result.test_name ?? "",
          severity: result.issue_severity ?? "UNKNOWN",
          confidence: result.issue_confidence ?? "UNKNOWN",
          file: result.filename ?? "",
          line: result.line_number ?? null,
          issue: result.issue_text ?? "",
        });
      }
    }
    if (code !== 0 && !findings.length && !report) {
      emit({ type: "error", message: `Bandit failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const bySeverity = {};
    for (const finding of findings) {
      bySeverity[finding.severity] = (bySeverity[finding.severity] ?? 0) + 1;
    }
    emit({
      type: "result",
      summary: `Bandit found ${findings.length} issues in ${target}.`,
      data: { target, total: findings.length, by_severity: bySeverity, findings: findings.slice(0, 100) },
    });
    emit({ type: "done", summary: `Bandit finished: ${findings.length} issues.` });
  });
});
