import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("enum4linux", ["-a", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `enum4linux failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const users = new Set();
    const groups = new Set();
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const userMatch = trimmed.match(/user:\[([^\]]+)\]/);
      if (userMatch) users.add(userMatch[1]);
      const groupMatch = trimmed.match(/group:\[([^\]]+)\]/);
      if (groupMatch) groups.add(groupMatch[1]);
    }
    if (code !== 0 && !users.size && !groups.size && !plain.trim()) {
      emit({ type: "error", message: `enum4linux failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `enum4linux found ${users.size} users and ${groups.size} groups on ${target}.`,
      data: { target, users: [...users].sort(), groups: [...groups].sort() },
    });
    emit({ type: "done", summary: `enum4linux finished: ${users.size} users, ${groups.size} groups.` });
  });
});
