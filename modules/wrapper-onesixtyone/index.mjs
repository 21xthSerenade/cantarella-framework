import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const community = String(request.options?.community ?? "public");
  const child = spawn("onesixtyone", ["-c", community, target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `onesixtyone failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const hosts = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/^(\d+\.\d+\.\d+\.\d+)\s+\[([^\]]+)\]/);
      if (!match) continue;
      hosts.push({ ip: match[1], community: match[2] });
    }
    if (code !== 0 && !hosts.length) {
      emit({ type: "error", message: `onesixtyone failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `onesixtyone found ${hosts.length} SNMP hosts on ${target}.`,
      data: { target, community, hosts: hosts.slice(0, 200) },
    });
    emit({ type: "done", summary: `onesixtyone finished: ${hosts.length} hosts.` });
  });
});
