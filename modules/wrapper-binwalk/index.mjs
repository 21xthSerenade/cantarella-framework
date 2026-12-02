import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("binwalk", [target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Binwalk failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const signatures = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      const match = trimmed.match(/^(\d+)\s+0x[0-9A-Fa-f]+\s+(.+)$/);
      if (!match) continue;
      signatures.push({ offset: Number(match[1]), description: match[2].trim() });
    }
    if (code !== 0 && !signatures.length) {
      emit({ type: "error", message: `Binwalk failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Binwalk found ${signatures.length} signatures in ${target}.`,
      data: { target, signatures: signatures.slice(0, 200) },
    });
    emit({ type: "done", summary: `Binwalk finished: ${signatures.length} signatures.` });
  });
});
