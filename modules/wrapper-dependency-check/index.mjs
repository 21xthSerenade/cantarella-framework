import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  run(request, target, emit).catch((error) => {
    emit({ type: "error", message: `Dependency-Check failed: ${error.message}` });
    process.exitCode = 1;
  });
});

async function run(request, target, emit) {
  const outDir = await mkdtemp(join(tmpdir(), "cantarella-depcheck-"));
  try {
    const child = spawn("dependency-check", ["--scan", target, "--format", "JSON", "--out", outDir], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    const code = await new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    let report = null;
    try {
      report = JSON.parse(await readFile(join(outDir, "dependency-check-report.json"), "utf8"));
    } catch {
      report = null;
    }
    const vulnerabilities = [];
    if (report && Array.isArray(report.dependencies)) {
      for (const dep of report.dependencies) {
        if (!Array.isArray(dep.vulnerabilities)) continue;
        for (const vuln of dep.vulnerabilities) {
          vulnerabilities.push({
            cve: vuln.name ?? "",
            severity: vuln.severity ?? "UNKNOWN",
            file: dep.fileName ?? "",
            description: vuln.description ?? "",
          });
        }
      }
    }
    if (code !== 0 && !vulnerabilities.length && !report) {
      emit({ type: "error", message: `Dependency-Check failed: ${stderr.trim() || stdout.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    if (!report) {
      emit({ type: "error", message: "Dependency-Check finished but no report file was produced." });
      process.exitCode = 1;
      return;
    }
    const bySeverity = {};
    for (const vuln of vulnerabilities) {
      bySeverity[vuln.severity] = (bySeverity[vuln.severity] ?? 0) + 1;
    }
    emit({
      type: "result",
      summary: `Dependency-Check found ${vulnerabilities.length} vulnerabilities in ${target}.`,
      data: { target, total: vulnerabilities.length, by_severity: bySeverity, vulnerabilities: vulnerabilities.slice(0, 100) },
    });
    emit({ type: "done", summary: `Dependency-Check finished: ${vulnerabilities.length} vulnerabilities.` });
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}
