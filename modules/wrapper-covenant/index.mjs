import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("Covenant", ["--version"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Covenant failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const match = plain.match(/(\d+\.\d+(?:\.\d+)?)/);
    const version = match ? match[1] : "";
    if (code !== 0 && !version && !plain.trim()) {
      emit({ type: "error", message: `Covenant failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: version ? `Covenant version ${version} is installed.` : "Covenant is installed.",
      data: { target, version },
    });
    emit({ type: "done", summary: version ? `Covenant finished: version ${version}.` : "Covenant finished." });
  });
});
