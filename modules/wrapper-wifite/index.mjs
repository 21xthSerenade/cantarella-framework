import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const wordlist = String(request.options?.wordlist ?? "wordlist.txt");
  const child = spawn("wifite", ["--all", "--dict", wordlist], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `wifite failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const cracked = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/Cracked/i.test(trimmed)) cracked.push(trimmed);
    }
    if (code !== 0 && !cracked.length && !plain.trim()) {
      emit({ type: "error", message: `wifite failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: cracked.length ? `wifite cracked ${cracked.length} networks.` : "wifite cracked no networks.",
      data: { target, wordlist, cracked: cracked.slice(0, 100) },
    });
    emit({ type: "done", summary: cracked.length ? `wifite finished: ${cracked.length} cracked.` : "wifite finished: none cracked." });
  });
});
