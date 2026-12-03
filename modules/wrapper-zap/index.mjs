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
  const dir = await mkdtemp(join(tmpdir(), "cantarella-zap-"));
  const report = join(dir, "report.html");
  const child = spawn("zap.sh", ["-cmd", "-quickurl", target, "-quickout", report], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `OWASP ZAP failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", async (code) => {
    let html = "";
    try {
      html = await readFile(report, "utf8");
    } catch {
      html = "";
    }
    const alerts = (html.match(/<tr>/gi) ?? []).length;
    if (code !== 0 && !alerts && !html.trim()) {
      emit({ type: "error", message: `OWASP ZAP failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `OWASP ZAP found ${alerts} alerts on ${target}.`,
      data: { target, alerts, report },
    });
    emit({ type: "done", summary: `OWASP ZAP finished: ${alerts} alerts.` });
  });
});
