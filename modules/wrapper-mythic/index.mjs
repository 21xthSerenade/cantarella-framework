import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("mythic", ["status"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Mythic failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const services = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/^(\S+):\s*(running|stopped|exited)/i);
      if (!match) continue;
      services.push({ name: match[1], status: match[2].toLowerCase() });
    }
    if (code !== 0 && !services.length && !plain.trim()) {
      emit({ type: "error", message: `Mythic failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const running = services.filter((service) => service.status === "running").length;
    emit({
      type: "result",
      summary: `Mythic has ${services.length} services, ${running} running.`,
      data: { target, services },
    });
    emit({ type: "done", summary: `Mythic finished: ${running} of ${services.length} services running.` });
  });
});
