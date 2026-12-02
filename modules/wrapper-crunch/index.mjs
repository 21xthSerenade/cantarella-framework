import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const min = String(request.options?.min ?? "1");
  const max = String(request.options?.max ?? "3");
  const child = spawn("crunch", [min, max, target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `crunch failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const words = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith("Crunch")) continue;
      words.push(trimmed);
    }
    if (code !== 0 && !words.length) {
      emit({ type: "error", message: `crunch failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `crunch generated ${words.length} words from ${target}.`,
      data: { target, min, max, words: words.length, sample: words.slice(0, 20) },
    });
    emit({ type: "done", summary: `crunch finished: ${words.length} words.` });
  });
});
