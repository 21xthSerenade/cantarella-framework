import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("arjun", ["-u", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Arjun failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const parameters = new Set();
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/Parameters found:\s*(.+)/i) || trimmed.match(/Found parameter:\s*(\S+)/i);
      if (match) {
        for (const name of match[1].split(",")) {
          const cleaned = name.trim();
          if (cleaned) parameters.add(cleaned);
        }
      }
    }
    if (code !== 0 && !parameters.size && !plain.trim()) {
      emit({ type: "error", message: `Arjun failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const list = [...parameters].sort();
    emit({
      type: "result",
      summary: list.length ? `Arjun found ${list.length} parameters on ${target}.` : `Arjun found no parameters on ${target}.`,
      data: { target, parameters: list },
    });
    emit({ type: "done", summary: list.length ? `Arjun finished: ${list.length} parameters.` : "Arjun finished: no parameters." });
  });
});
