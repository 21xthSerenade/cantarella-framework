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
    emit({ type: "error", message: `Gitleaks failed: ${error.message}` });
    process.exitCode = 1;
  });
});

async function run(request, target, emit) {
  const outDir = await mkdtemp(join(tmpdir(), "cantarella-gitleaks-"));
  const reportPath = join(outDir, "gitleaks.json");
  try {
    const child = spawn("gitleaks", ["detect", "--source", target, "--no-git", "--report-format", "json", "--report-path", reportPath], { stdio: ["ignore", "pipe", "pipe"] });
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
      const raw = await readFile(reportPath, "utf8");
      report = JSON.parse(raw || "[]");
    } catch {
      report = null;
    }
    const findings = [];
    if (Array.isArray(report)) {
      for (const finding of report) {
        findings.push({
          rule: finding.RuleID ?? "",
          description: finding.Description ?? "",
          file: finding.File ?? "",
          line: finding.StartLine ?? null,
        });
      }
    }
    if (code !== 0 && !findings.length && !report) {
      emit({ type: "error", message: `Gitleaks failed: ${stderr.trim() || stdout.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Gitleaks found ${findings.length} secrets in ${target}.`,
      data: { target, total: findings.length, findings: findings.slice(0, 100) },
    });
    emit({ type: "done", summary: `Gitleaks finished: ${findings.length} secrets.` });
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}
