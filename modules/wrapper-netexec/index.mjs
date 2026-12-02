import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const protocol = String(request.options?.protocol ?? "smb");
  const child = spawn("nxc", [protocol, target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `NetExec failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const hosts = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      const match = trimmed.match(/^([A-Z]+)\s+(\d+\.\d+\.\d+\.\d+)\s+(\d+)\s+(\S+)(?:\s+\[\*\]\s*(.*))?$/);
      if (!match) continue;
      hosts.push({ protocol: match[1], host: match[2], port: Number(match[3]), name: match[4], info: (match[5] ?? "").trim() });
    }
    if (code !== 0 && !hosts.length) {
      emit({ type: "error", message: `NetExec failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `NetExec found ${hosts.length} hosts on ${target}.`,
      data: { target, protocol, hosts: hosts.slice(0, 200) },
    });
    emit({ type: "done", summary: `NetExec finished: ${hosts.length} hosts.` });
  });
});
