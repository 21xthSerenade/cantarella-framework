import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("ssh-audit", ["-j", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `ssh-audit failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let report = null;
    try {
      report = JSON.parse(stdout);
    } catch {
      report = null;
    }
    if (code !== 0 && !report) {
      emit({ type: "error", message: `ssh-audit failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const recommendations = Array.isArray(report?.recommendations) ? report.recommendations : [];
    emit({
      type: "result",
      summary: `ssh-audit reported ${recommendations.length} recommendations for ${target}.`,
      data: { target, banner: report?.banner ?? "", grade: report?.grade ?? "", recommendations: recommendations.slice(0, 100) },
    });
    emit({ type: "done", summary: `ssh-audit finished: ${recommendations.length} recommendations.` });
  });
});
