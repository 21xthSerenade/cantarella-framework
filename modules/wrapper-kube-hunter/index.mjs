import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("kube-hunter", ["--remote", target, "--report", "json"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `kube-hunter failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    let vulnerabilities = [];
    try {
      const parsed = JSON.parse(plain.trim());
      if (Array.isArray(parsed.vulnerabilities)) vulnerabilities = parsed.vulnerabilities;
      else if (Array.isArray(parsed)) vulnerabilities = parsed;
    } catch {
      vulnerabilities = [];
    }
    if (code !== 0 && !vulnerabilities.length && !plain.trim()) {
      emit({ type: "error", message: `kube-hunter failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `kube-hunter found ${vulnerabilities.length} vulnerabilities on ${target}.`,
      data: {
        target,
        vulnerabilities: vulnerabilities.slice(0, 100).map((entry) => ({ vulnerability: entry.vulnerability ?? entry.name ?? "", severity: entry.severity ?? "" })),
      },
    });
    emit({ type: "done", summary: `kube-hunter finished: ${vulnerabilities.length} vulnerabilities.` });
  });
});
