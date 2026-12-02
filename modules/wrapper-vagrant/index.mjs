import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("vagrant", ["status", "--machine-readable"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Vagrant failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const machines = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parts = trimmed.split(",");
      if (parts.length < 4) continue;
      if (parts[2] !== "state") continue;
      machines.push({ name: parts[1], state: parts[3] });
    }
    if (code !== 0 && !machines.length && !plain.trim()) {
      emit({ type: "error", message: `Vagrant failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Vagrant found ${machines.length} machines.`,
      data: { target, machines: machines.slice(0, 100) },
    });
    emit({ type: "done", summary: `Vagrant finished: ${machines.length} machines.` });
  });
});
