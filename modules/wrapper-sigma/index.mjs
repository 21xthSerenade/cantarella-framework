import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const backend = String(request.options?.backend ?? "splunk");
  const child = spawn("sigma", ["convert", "--target", backend, target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Sigma failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const query = stdout.replace(/\x1b\[[0-9;]*m/g, "").trim();
    if (code !== 0 && !query) {
      emit({ type: "error", message: `Sigma failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Sigma converted ${target} to a ${backend} query.`,
      data: { target, backend, query },
    });
    emit({ type: "done", summary: `Sigma finished: query for ${backend}.` });
  });
});
