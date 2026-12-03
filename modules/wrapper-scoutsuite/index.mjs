import { spawn } from "node:child_process";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const dir = await mkdtemp(join(tmpdir(), "cantarella-scoutsuite-"));
  const child = spawn("scout", ["aws", "--report-dir", dir, "--no-browser"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `ScoutSuite failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", async (code) => {
    const details = [];
    let services = 0;
    let danger = 0;
    try {
      const resultsDir = join(dir, "scoutsuite-report", "scoutsuite-results");
      const files = await readdir(resultsDir);
      const reportFile = files.find((file) => file.startsWith("scoutsuite_results_"));
      if (reportFile) {
        const raw = await readFile(join(resultsDir, reportFile), "utf8");
        const jsonText = raw.replace(/^scoutsuite_results\s*=\s*/, "").replace(/;\s*$/, "").trim();
        const parsed = JSON.parse(jsonText);
        const servicesData = parsed.services ?? {};
        services = Object.keys(servicesData).length;
        for (const [service, serviceData] of Object.entries(servicesData)) {
          const findings = serviceData.findings ?? {};
          for (const [rule, finding] of Object.entries(findings)) {
            const level = String(finding.level ?? "").toLowerCase();
            if (level === "danger") danger += 1;
            details.push({ service, rule, level, items: Array.isArray(finding.items) ? finding.items.slice(0, 10) : [] });
          }
        }
      }
    } catch {
      // no report file, keep empty
    }
    if (code !== 0 && !details.length) {
      emit({ type: "error", message: `ScoutSuite failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `ScoutSuite found ${details.length} findings across ${services} services (${danger} danger).`,
      data: { target, services, findings: details.length, danger, details: details.slice(0, 100) },
    });
    emit({ type: "done", summary: `ScoutSuite finished: ${details.length} findings.` });
  });
});
