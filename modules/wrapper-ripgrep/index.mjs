import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const pattern = String(request.options?.pattern ?? "TODO|FIXME");
  const child = spawn("rg", ["-n", "--no-heading", pattern, target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `ripgrep failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const matches = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/^(.+?):(\d+):(.*)$/);
      if (!match) continue;
      matches.push({ file: match[1], line: Number(match[2]), content: match[3].trim().slice(0, 200) });
    }
    if (code !== 0 && code !== 1 && !matches.length) {
      emit({ type: "error", message: `ripgrep failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `ripgrep found ${matches.length} matches for ${pattern} in ${target}.`,
      data: { target, pattern, matches: matches.slice(0, 100) },
    });
    emit({ type: "done", summary: `ripgrep finished: ${matches.length} matches.` });
  });
});
