import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("terrascan", ["scan", "-t", "terraform", "-d", target, "-o", "json"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Terrascan failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let report = null;
    try {
      report = JSON.parse(stdout);
    } catch {
      report = null;
    }
    const violations = [];
    const raw = Array.isArray(report?.results?.violations) ? report.results.violations : [];
    for (const violation of raw) {
      violations.push({ rule: violation.rule_name ?? "", severity: violation.severity ?? "unknown", description: violation.description ?? "", resource: violation.resource_name ?? "" });
    }
    if (code !== 0 && !violations.length && !report) {
      emit({ type: "error", message: `Terrascan failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const bySeverity = {};
    for (const violation of violations) {
      bySeverity[violation.severity] = (bySeverity[violation.severity] ?? 0) + 1;
    }
    emit({
      type: "result",
      summary: `Terrascan found ${violations.length} violations in ${target}.`,
      data: { target, total: violations.length, by_severity: bySeverity, violations: violations.slice(0, 100) },
    });
    emit({ type: "done", summary: `Terrascan finished: ${violations.length} violations.` });
  });
});
