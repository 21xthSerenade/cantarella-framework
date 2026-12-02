import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("searchsploit", [target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `searchsploit failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const exploits = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (!trimmed.includes(" | ")) continue;
      if (/^Exploit Title/i.test(trimmed)) continue;
      if (/^-+$/.test(trimmed.replace(/\|/g, "").trim())) continue;
      const parts = trimmed.split(" | ");
      if (parts.length < 2) continue;
      exploits.push({ title: parts[0].trim(), path: parts[1].trim() });
    }
    if (code !== 0 && !exploits.length) {
      emit({ type: "error", message: `searchsploit failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `searchsploit found ${exploits.length} exploits for ${target}.`,
      data: { target, exploits: exploits.slice(0, 100) },
    });
    emit({ type: "done", summary: `searchsploit finished: ${exploits.length} exploits.` });
  });
});
