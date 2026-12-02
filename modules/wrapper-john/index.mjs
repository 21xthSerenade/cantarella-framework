import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const wordlist = String(request.options?.wordlist ?? "/usr/share/wordlists/rockyou.txt");
  const child = spawn("john", [`--wordlist=${wordlist}`, target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `John failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const credentials = [];
    let cracked = 0;
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      const countMatch = trimmed.match(/(\d+) password hashes? cracked/i);
      if (countMatch) cracked = Math.max(cracked, Number(countMatch[1]));
      const credMatch = trimmed.match(/^(\S+)\s+\(([^)]+)\)$/);
      if (credMatch && !/^Session/i.test(trimmed)) {
        credentials.push({ password: credMatch[1], user: credMatch[2] });
      }
    }
    if (code !== 0 && !credentials.length && !cracked) {
      emit({ type: "error", message: `John failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    if (!cracked) cracked = credentials.length;
    emit({
      type: "result",
      summary: `John cracked ${cracked} password hashes from ${target}.`,
      data: { target, cracked, credentials: credentials.slice(0, 100) },
    });
    emit({ type: "done", summary: `John finished: ${cracked} password hashes cracked.` });
  });
});
