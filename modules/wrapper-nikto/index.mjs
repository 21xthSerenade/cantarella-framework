import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("nikto", ["-h", target, "-nointeractive"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Nikto failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const lines = stdout.split("\n").map((line) => line.trim()).filter((line) => line.startsWith("+"));
    if (code !== 0 && !lines.length) {
      emit({ type: "error", message: `Nikto failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({ type: "result", summary: `Nikto reported ${lines.length} lines for ${target}.`, data: { target, findings: lines.slice(0, 200) } });
    emit({ type: "done", summary: "Nikto scan finished." });
  });
});
