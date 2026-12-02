import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const wordlist = String(request.options?.wordlist ?? "/usr/share/wordlists/dirb/common.txt");
  const child = spawn("gobuster", ["dir", "-u", target, "-w", wordlist], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Gobuster failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const paths = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      const match = trimmed.match(/^(\S+)\s+\(Status:\s+(\d+)\)\s+\[Size:\s+(\d+)\]/);
      if (!match) continue;
      paths.push({ path: match[1], status: Number(match[2]), size: Number(match[3]) });
    }
    if (code !== 0 && !paths.length) {
      emit({ type: "error", message: `Gobuster failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Gobuster found ${paths.length} paths on ${target}.`,
      data: { target, paths: paths.slice(0, 500) },
    });
    emit({ type: "done", summary: `Gobuster finished: ${paths.length} paths.` });
  });
});
