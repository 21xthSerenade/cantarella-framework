import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("hadolint", ["--format", "json", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Hadolint failed: ${error.message}` });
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
        items.push({ line: finding.line ?? null, code: finding.code ?? "", level: finding.level ?? "", message: finding.message ?? "" });
      }
    }
    if (code !== 0 && !items.length && !findings) {
      emit({ type: "error", message: `Hadolint failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const byLevel = {};
    for (const item of items) {
      byLevel[item.level] = (byLevel[item.level] ?? 0) + 1;
    }
    emit({
      type: "result",
      summary: `Hadolint found ${items.length} findings in ${target}.`,
      data: { target, total: items.length, by_level: byLevel, findings: items.slice(0, 100) },
    });
    emit({ type: "done", summary: `Hadolint finished: ${items.length} findings.` });
  });
});
