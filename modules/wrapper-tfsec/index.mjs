import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("tfsec", [target, "--format", "json"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `tfsec failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    let findings = [];
    try {
      const parsed = JSON.parse(plain.trim());
      const results = Array.isArray(parsed.results) ? parsed.results : [];
      for (const entry of results) {
        findings.push({ rule: entry.rule_id ?? "", severity: entry.severity ?? "", description: entry.description ?? "", resource: entry.resource ?? "" });
      }
    } catch {
      findings = [];
    }
    if (code !== 0 && !findings.length && !plain.trim()) {
      emit({ type: "error", message: `tfsec failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `tfsec found ${findings.length} findings in ${target}.`,
      data: { target, findings: findings.slice(0, 100) },
    });
    emit({ type: "done", summary: `tfsec finished: ${findings.length} findings.` });
  });
});
