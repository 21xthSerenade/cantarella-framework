import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("ansible-lint", ["--format", "json", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `ansible-lint failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let findings = null;
    try {
      findings = JSON.parse(stdout);
    } catch {
      findings = null;
    }
    const items = [];
    if (Array.isArray(findings)) {
      for (const finding of findings) {
        items.push({ file: finding.filename ?? "", line: finding.line ?? null, tag: finding.tag ?? "", severity: finding.severity ?? "", message: finding.message ?? "" });
      }
    }
    if (code !== 0 && !items.length && !findings) {
      emit({ type: "error", message: `ansible-lint failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const bySeverity = {};
    for (const item of items) {
      bySeverity[item.severity] = (bySeverity[item.severity] ?? 0) + 1;
    }
    emit({
      type: "result",
      summary: `ansible-lint found ${items.length} findings in ${target}.`,
      data: { target, total: items.length, by_severity: bySeverity, findings: items.slice(0, 100) },
    });
    emit({ type: "done", summary: `ansible-lint finished: ${items.length} findings.` });
  });
});
