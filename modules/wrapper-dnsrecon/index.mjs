import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("dnsrecon", ["-d", target, "-t", "std"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `dnsrecon failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const records = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/^\[\*\]\s+(\w+)\s+(\S+)\s+(.+)$/);
      if (!match) continue;
      records.push({ type: match[1], name: match[2], value: match[3].trim() });
    }
    if (code !== 0 && !records.length) {
      emit({ type: "error", message: `dnsrecon failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `dnsrecon found ${records.length} DNS records for ${target}.`,
      data: { target, records: records.slice(0, 200) },
    });
    emit({ type: "done", summary: `dnsrecon finished: ${records.length} records.` });
  });
});
