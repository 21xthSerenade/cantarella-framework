import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const child = spawn("prowler", ["aws", "--output-formats", "json"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Prowler failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const findings = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      const match = trimmed.match(/^(PASS|FAIL|MUTED)\s+(.+)$/);
      if (!match) continue;
      findings.push({ status: match[1], check: match[2].trim() });
    }
    if (code !== 0 && !findings.length) {
      emit({ type: "error", message: `Prowler failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const passed = findings.filter((finding) => finding.status === "PASS").length;
    const failed = findings.filter((finding) => finding.status === "FAIL").length;
    emit({
      type: "result",
      summary: `Prowler reported ${failed} failing and ${passed} passing checks.`,
      data: { passed, failed, findings: findings.slice(0, 200) },
    });
    emit({ type: "done", summary: `Prowler audit finished: ${failed} failing, ${passed} passing.` });
  });
});
