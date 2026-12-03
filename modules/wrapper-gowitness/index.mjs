import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("gowitness", ["single", "--url", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `gowitness failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const screenshots = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/(?:Screenshot written to|wrote screenshot to|saved to)\s+(\S+\.(?:png|jpg|jpeg))/i);
      if (match) screenshots.push(match[1]);
    }
    if (code !== 0 && !screenshots.length && !plain.trim()) {
      emit({ type: "error", message: `gowitness failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: screenshots.length ? `gowitness saved ${screenshots.length} screenshots for ${target}.` : `gowitness saved no screenshots for ${target}.`,
      data: { target, screenshots },
    });
    emit({ type: "done", summary: screenshots.length ? `gowitness finished: ${screenshots.length} screenshots.` : "gowitness finished: no screenshots." });
  });
});
