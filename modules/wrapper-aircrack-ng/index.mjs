import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const wordlist = String(request.options?.wordlist ?? "/usr/share/wordlists/rockyou.txt");
  const child = spawn("aircrack-ng", ["-w", wordlist, target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Aircrack-ng failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const match = plain.match(/KEY FOUND!\s*\[\s*(.+?)\s*\]/);
    const keyFound = Boolean(match);
    if (code !== 0 && !keyFound) {
      emit({ type: "error", message: `Aircrack-ng failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: keyFound ? `Aircrack-ng found the key for ${target}.` : `Aircrack-ng did not find the key for ${target}.`,
      data: { target, wordlist, key_found: keyFound, key: match ? match[1] : null },
    });
    emit({ type: "done", summary: `Aircrack-ng finished: key ${keyFound ? "found" : "not found"}.` });
  });
});
