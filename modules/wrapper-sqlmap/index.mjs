import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("sqlmap", ["-u", target, "--batch", "--level=1", "--risk=1"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `sqlmap failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const lines = stdout.split("\n").map((line) => line.trim()).filter(Boolean);
    const interesting = lines.filter((line) => /injectable|vulnerable|parameter|back-end DBMS/i.test(line));
    if (code !== 0 && !lines.length) {
      emit({ type: "error", message: `sqlmap failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: interesting.length ? `sqlmap reported ${interesting.length} interesting lines for ${target}.` : `sqlmap finished for ${target} with no injectable parameter reported.`,
      data: { target, findings: interesting.slice(0, 100) },
    });
    emit({ type: "done", summary: "sqlmap scan finished." });
  });
});
