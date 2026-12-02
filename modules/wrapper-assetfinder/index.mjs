import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("assetfinder", ["--subs-only", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Assetfinder failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const subdomains = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (!/^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(trimmed)) continue;
      if (trimmed === target) continue;
      if (!trimmed.endsWith(`.${target}`)) continue;
      subdomains.push(trimmed);
    }
    if (code !== 0 && !subdomains.length) {
      emit({ type: "error", message: `Assetfinder failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Assetfinder found ${subdomains.length} subdomains for ${target}.`,
      data: { target, subdomains: [...new Set(subdomains)].slice(0, 500) },
    });
    emit({ type: "done", summary: `Assetfinder finished: ${subdomains.length} subdomains.` });
  });
});
