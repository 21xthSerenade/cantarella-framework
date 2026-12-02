import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const child = spawn("lynis", ["audit", "system", "--quiet"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Lynis failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const findings = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      const warning = trimmed.match(/^\[ WARNING \]\s*(.+)$/);
      const suggestion = trimmed.match(/^\[ SUGGESTION \]\s*(.+)$/);
      if (warning) findings.push({ level: "warning", text: warning[1].trim() });
      else if (suggestion) findings.push({ level: "suggestion", text: suggestion[1].trim() });
    }
    if (code !== 0 && !findings.length) {
      emit({ type: "error", message: `Lynis failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const warnings = findings.filter((finding) => finding.level === "warning").length;
    const suggestions = findings.length - warnings;
    emit({
      type: "result",
      summary: `Lynis reported ${warnings} warnings and ${suggestions} suggestions.`,
      data: { warnings, suggestions, findings: findings.slice(0, 200) },
    });
    emit({ type: "done", summary: `Lynis audit finished: ${findings.length} findings.` });
  });
});
