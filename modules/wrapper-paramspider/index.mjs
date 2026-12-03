import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("paramspider", ["-d", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `ParamSpider failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const urls = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (!trimmed.includes("?")) continue;
      const match = trimmed.match(/https?:\/\/\S+/);
      if (match) urls.push(match[0]);
    }
    if (code !== 0 && !urls.length && !plain.trim()) {
      emit({ type: "error", message: `ParamSpider failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `ParamSpider found ${urls.length} URLs with parameters for ${target}.`,
      data: { target, urls: urls.slice(0, 100) },
    });
    emit({ type: "done", summary: `ParamSpider finished: ${urls.length} URLs.` });
  });
});
