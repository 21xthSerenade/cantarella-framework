import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("eslint", [target, "--format", "json"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `ESLint failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const issues = [];
    try {
      const parsed = JSON.parse(plain.trim());
      if (Array.isArray(parsed)) {
        for (const file of parsed) {
          const messages = Array.isArray(file.messages) ? file.messages : [];
          for (const message of messages) {
            issues.push({
              file: file.filePath ?? "",
              rule: message.ruleId ?? "",
              severity: message.severity ?? 0,
              line: message.line ?? null,
              message: message.message ?? "",
            });
          }
        }
      }
    } catch {
      // not JSON, keep empty
    }
    if (code !== 0 && !issues.length && !plain.trim()) {
      emit({ type: "error", message: `ESLint failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `ESLint found ${issues.length} issues in ${target}.`,
      data: { target, issues: issues.slice(0, 100) },
    });
    emit({ type: "done", summary: `ESLint finished: ${issues.length} issues.` });
  });
});
