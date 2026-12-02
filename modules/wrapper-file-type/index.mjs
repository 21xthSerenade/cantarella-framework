import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("file", ["-b", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `file failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const type = stdout.trim().split("\n")[0] ?? "";
    if (code !== 0 || !type) {
      emit({ type: "error", message: `file failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `${target} is ${type}.`,
      data: { target, type },
    });
    emit({ type: "done", summary: `file finished: ${type}.` });
  });
});
