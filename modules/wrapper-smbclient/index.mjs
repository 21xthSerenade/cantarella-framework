import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("smbclient", ["-L", target, "-N"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `smbclient failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const shares = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/^(\S+)\s+(Disk|Printer|IPC)\s*(.*)$/);
      if (!match) continue;
      shares.push({ name: match[1], type: match[2], comment: match[3].trim() });
    }
    if (code !== 0 && !shares.length) {
      emit({ type: "error", message: `smbclient failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `smbclient found ${shares.length} shares on ${target}.`,
      data: { target, shares: shares.slice(0, 100) },
    });
    emit({ type: "done", summary: `smbclient finished: ${shares.length} shares.` });
  });
});
