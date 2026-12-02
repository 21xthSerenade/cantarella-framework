import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const user = String(request.options?.user ?? "admin");
  const wordlist = String(request.options?.wordlist ?? "/usr/share/wordlists/rockyou.txt");
  const service = String(request.options?.service ?? "ssh");
  const child = spawn("hydra", ["-l", user, "-P", wordlist, target, service], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Hydra failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const credentials = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      const match = trimmed.match(/\[(\d+)\]\[(\S+)\]\s+host:\s+(\S+)\s+login:\s+(\S+)\s+password:\s+(.+)$/);
      if (!match) continue;
      credentials.push({ port: Number(match[1]), service: match[2], host: match[3], login: match[4], password: match[5].trim() });
    }
    if (code !== 0 && !credentials.length) {
      emit({ type: "error", message: `Hydra failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Hydra found ${credentials.length} valid credentials for ${target}.`,
      data: { target, service, credentials: credentials.slice(0, 100) },
    });
    emit({ type: "done", summary: `Hydra finished: ${credentials.length} valid credentials.` });
  });
});
