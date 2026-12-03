import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("ausearch", ["-k", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `ausearch failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    let records = 0;
    const types = new Set();
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed === "----") {
        records += 1;
        continue;
      }
      const match = trimmed.match(/^type=(\S+)/);
      if (match) types.add(match[1]);
    }
    if (code !== 0 && !records && !plain.trim()) {
      emit({ type: "error", message: `ausearch failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `ausearch found ${records} records for key ${target}.`,
      data: { target, records, types: [...types].sort() },
    });
    emit({ type: "done", summary: `ausearch finished: ${records} records.` });
  });
});
