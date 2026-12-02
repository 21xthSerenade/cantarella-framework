import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("mobsfscan", ["--json", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `MobSFScan failed: ${error.message}` });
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
    const raw = Array.isArray(report?.results) ? report.results : [];
    for (const finding of raw) {
      findings.push({ title: finding.title ?? "", severity: finding.severity ?? "UNKNOWN", file: finding.file ?? "" });
    }
    if (code !== 0 && !findings.length && !report) {
      emit({ type: "error", message: `MobSFScan failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const bySeverity = {};
    for (const finding of findings) {
      bySeverity[finding.severity] = (bySeverity[finding.severity] ?? 0) + 1;
    }
    emit({
      type: "result",
      summary: `MobSFScan found ${findings.length} findings in ${target}.`,
      data: { target, total: findings.length, by_severity: bySeverity, findings: findings.slice(0, 100) },
    });
    emit({ type: "done", summary: `MobSFScan finished: ${findings.length} findings.` });
  });
});
