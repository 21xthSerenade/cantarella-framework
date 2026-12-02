import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("flawfinder", [target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Flawfinder failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const findings = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      const match = trimmed.match(/^(.*?):(\d+):\s+\[(\d+)\]\s+\(([^)]+)\)\s+(.+)$/);
      if (!match) continue;
      findings.push({ file: match[1], line: Number(match[2]), level: Number(match[3]), category: match[4], description: match[5].trim() });
    }
    if (code !== 0 && !findings.length) {
      emit({ type: "error", message: `Flawfinder failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Flawfinder found ${findings.length} risky calls in ${target}.`,
      data: { target, total: findings.length, findings: findings.slice(0, 100) },
    });
    emit({ type: "done", summary: `Flawfinder finished: ${findings.length} risky calls.` });
  });
});
