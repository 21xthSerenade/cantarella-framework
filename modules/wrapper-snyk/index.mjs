import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("snyk", ["test", "--json", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Snyk failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let report = null;
    try {
      report = JSON.parse(stdout);
    } catch {
      report = null;
    }
    const vulnerabilities = [];
    const raw = Array.isArray(report?.vulnerabilities) ? report.vulnerabilities : [];
    for (const vuln of raw) {
      vulnerabilities.push({ id: vuln.id ?? "", title: vuln.title ?? "", severity: vuln.severity ?? "unknown", package: vuln.packageName ?? "" });
    }
    if (code !== 0 && !vulnerabilities.length && !report) {
      emit({ type: "error", message: `Snyk failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const bySeverity = {};
    for (const vuln of vulnerabilities) {
      bySeverity[vuln.severity] = (bySeverity[vuln.severity] ?? 0) + 1;
    }
    emit({
      type: "result",
      summary: `Snyk found ${vulnerabilities.length} vulnerabilities in ${target}.`,
      data: { target, total: vulnerabilities.length, by_severity: bySeverity, vulnerabilities: vulnerabilities.slice(0, 100) },
    });
    emit({ type: "done", summary: `Snyk finished: ${vulnerabilities.length} vulnerabilities.` });
  });
});
