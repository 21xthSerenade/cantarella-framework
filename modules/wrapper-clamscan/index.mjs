import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("clamscan", ["-r", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `ClamAV failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const infected = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      const match = trimmed.match(/^(.+?):\s+(.+?)\s+FOUND$/);
      if (!match) continue;
      infected.push({ file: match[1], signature: match[2] });
    }
    if (code !== 0 && !infected.length && !/Infected files:/.test(plain)) {
      emit({ type: "error", message: `ClamAV failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `ClamAV found ${infected.length} infected files in ${target}.`,
      data: { target, infected_count: infected.length, infected: infected.slice(0, 100) },
    });
    emit({ type: "done", summary: `ClamAV scan finished: ${infected.length} infected files.` });
  });
});
