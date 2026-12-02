import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("fls", ["-r", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `fls failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const entries = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      const match = trimmed.match(/^([rwdl-])\/([rwdl-])\s+(\d+):\s+(.+)$/);
      if (!match) continue;
      entries.push({ type: `${match[1]}/${match[2]}`, inode: Number(match[3]), name: match[4].trim() });
    }
    if (code !== 0 && !entries.length) {
      emit({ type: "error", message: `fls failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `fls listed ${entries.length} entries in ${target}.`,
      data: { target, entries: entries.slice(0, 500) },
    });
    emit({ type: "done", summary: `fls finished: ${entries.length} entries.` });
  });
});
