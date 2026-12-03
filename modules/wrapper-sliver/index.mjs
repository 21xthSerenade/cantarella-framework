import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("sliver-server", ["--version"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Sliver failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const match = plain.match(/v?(\d+\.\d+\.\d+)/);
    const version = match ? match[1] : "";
    if (code !== 0 && !version && !plain.trim()) {
      emit({ type: "error", message: `Sliver failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: version ? `Sliver server version ${version} is installed.` : "Sliver server is installed.",
      data: { target, version },
    });
    emit({ type: "done", summary: version ? `Sliver finished: version ${version}.` : "Sliver finished." });
  });
});
