import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("trivy", ["fs", target, "--format", "json", "--quiet"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Trivy failed: ${error.message}` });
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
    if (report && Array.isArray(report.Results)) {
      for (const result of report.Results) {
        if (!Array.isArray(result.Vulnerabilities)) continue;
        for (const vuln of result.Vulnerabilities) {
          vulnerabilities.push({
            cve: vuln.VulnerabilityID ?? "",
            severity: vuln.Severity ?? "UNKNOWN",
            package: vuln.PkgName ?? "",
            installed_version: vuln.InstalledVersion ?? "",
            title: vuln.Title ?? "",
          });
        }
      }
    }
    if (code !== 0 && !vulnerabilities.length && !report) {
      emit({ type: "error", message: `Trivy failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const bySeverity = {};
    for (const vuln of vulnerabilities) {
      bySeverity[vuln.severity] = (bySeverity[vuln.severity] ?? 0) + 1;
    }
    emit({
      type: "result",
      summary: `Trivy found ${vulnerabilities.length} vulnerabilities in ${target}.`,
      data: { target, total: vulnerabilities.length, by_severity: bySeverity, vulnerabilities: vulnerabilities.slice(0, 100) },
    });
    emit({ type: "done", summary: `Trivy scan finished: ${vulnerabilities.length} vulnerabilities.` });
  });
});
