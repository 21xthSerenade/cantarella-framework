import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const community = String(request.options?.community ?? "public");
  const child = spawn("snmpwalk", ["-v2c", "-c", community, target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `snmpwalk failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const entries = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/^(\S+)\s+=\s+(\w+):\s*(.*)$/);
      if (!match) continue;
      entries.push({ oid: match[1], type: match[2], value: match[3].trim() });
    }
    if (code !== 0 && !entries.length) {
      emit({ type: "error", message: `snmpwalk failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `snmpwalk returned ${entries.length} entries from ${target}.`,
      data: { target, community, entries: entries.slice(0, 200) },
    });
    emit({ type: "done", summary: `snmpwalk finished: ${entries.length} entries.` });
  });
});
