import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const child = spawn("kube-bench", [], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `kube-bench failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const checks = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      const match = trimmed.match(/^\[(PASS|FAIL|WARN|INFO)\]\s+(\d+\.\d+\.\d+)\s+(.+)$/);
      if (!match) continue;
      checks.push({ status: match[1], id: match[2], description: match[3].trim() });
    }
    if (code !== 0 && !checks.length) {
      emit({ type: "error", message: `kube-bench failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const passed = checks.filter((check) => check.status === "PASS").length;
    const failed = checks.filter((check) => check.status === "FAIL").length;
    emit({
      type: "result",
      summary: `kube-bench reported ${failed} failed and ${passed} passed checks.`,
      data: { passed, failed, checks: checks.slice(0, 200) },
    });
    emit({ type: "done", summary: `kube-bench finished: ${failed} failed, ${passed} passed.` });
  });
});
