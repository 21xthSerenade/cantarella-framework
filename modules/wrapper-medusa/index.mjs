import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const user = String(request.options?.user ?? "root");
  const wordlist = String(request.options?.wordlist ?? "wordlist.txt");
  const service = String(request.options?.module ?? "ssh");
  const child = spawn("medusa", ["-h", target, "-u", user, "-P", wordlist, "-M", service], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Medusa failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const accounts = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (!/ACCOUNT FOUND/i.test(trimmed)) continue;
      const match = trimmed.match(/User:\s*(\S+)\s+Password:\s*(\S+)/);
      if (match) accounts.push({ user: match[1], password: match[2] });
    }
    if (code !== 0 && !accounts.length && !plain.trim()) {
      emit({ type: "error", message: `Medusa failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: accounts.length ? `Medusa found ${accounts.length} valid credentials on ${target}.` : `Medusa found no valid credentials on ${target}.`,
      data: { target, module: service, accounts: accounts.slice(0, 100) },
    });
    emit({ type: "done", summary: accounts.length ? `Medusa finished: ${accounts.length} valid credentials.` : "Medusa finished: no valid credentials." });
  });
});
