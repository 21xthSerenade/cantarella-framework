import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const mode = String(request.options?.mode ?? 0);
  const wordlist = String(request.options?.wordlist ?? "/usr/share/wordlists/rockyou.txt");
  const child = spawn("hashcat", ["-m", mode, "-a", "0", target, wordlist], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Hashcat failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    let cracked = 0;
    let total = 0;
    const match = plain.match(/Recovered[.:\s]+(\d+)\s*\/\s*(\d+)/);
    if (match) {
      cracked = Number(match[1]);
      total = Number(match[2]);
    }
    if (code !== 0 && !match) {
      emit({ type: "error", message: `Hashcat failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Hashcat recovered ${cracked} of ${total} hashes from ${target}.`,
      data: { target, mode: Number(mode), cracked, total },
    });
    emit({ type: "done", summary: `Hashcat finished: ${cracked} of ${total} hashes recovered.` });
  });
});
