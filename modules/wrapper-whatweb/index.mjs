import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("whatweb", ["--log-json=-", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `WhatWeb failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let plugins = [];
    try {
      const parsed = JSON.parse(stdout);
      plugins = Object.keys(parsed[0]?.plugins ?? {});
    } catch {}
    if (code !== 0 && !plugins.length) {
      emit({ type: "error", message: `WhatWeb failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({ type: "result", summary: `WhatWeb detected ${plugins.length} technologies on ${target}.`, data: { target, technologies: plugins } });
    emit({ type: "done", summary: "WhatWeb scan finished." });
  });
});
