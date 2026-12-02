import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("xsstrike", ["-u", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `XSStrike failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const findings = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/vulnerable/i.test(trimmed)) findings.push(trimmed);
    }
    if (code !== 0 && !findings.length && !plain.trim()) {
      emit({ type: "error", message: `XSStrike failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: findings.length ? `XSStrike found ${findings.length} vulnerable reflections on ${target}.` : `XSStrike found no XSS on ${target}.`,
      data: { target, vulnerable: findings.length > 0, findings: findings.slice(0, 100) },
    });
    emit({ type: "done", summary: findings.length ? `XSStrike finished: ${findings.length} vulnerable reflections.` : "XSStrike finished: no XSS found." });
  });
});
