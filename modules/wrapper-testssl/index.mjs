import { spawn } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const dir = await mkdtemp(join(tmpdir(), "cantarella-testssl-"));
  const report = join(dir, "report.json");
  const child = spawn("testssl.sh", ["--jsonfile", report, target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `testssl.sh failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", async (code) => {
    let findings = [];
    try {
      const parsed = JSON.parse(await readFile(report, "utf8"));
      const scanResult = Array.isArray(parsed.scanResult) ? parsed.scanResult : [];
      for (const entry of scanResult) {
        const severity = String(entry.severity ?? "").toUpperCase();
        if (severity && severity !== "OK" && severity !== "INFO") {
          findings.push({ id: entry.id ?? "", severity, finding: entry.finding ?? "" });
        }
      }
    } catch {
      findings = [];
    }
    if (code !== 0 && !findings.length) {
      emit({ type: "error", message: `testssl.sh failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `testssl.sh found ${findings.length} findings on ${target}.`,
      data: { target, findings: findings.slice(0, 100) },
    });
    emit({ type: "done", summary: `testssl.sh finished: ${findings.length} findings.` });
  });
});
