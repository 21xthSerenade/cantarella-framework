import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("cloudsploit", ["scan", "--config", target, "--console", "json"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `CloudSploit failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const results = [];
    const whole = plain.trim();
    if (whole.startsWith("[")) {
      try {
        const parsed = JSON.parse(whole);
        if (Array.isArray(parsed)) results.push(...parsed);
      } catch {
        // fall through to line parsing
      }
    }
    if (!results.length) {
      for (const line of plain.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed.plugin) results.push(parsed);
        } catch {
          // not a JSON line, skip
        }
      }
    }
    if (code !== 0 && !results.length && !plain.trim()) {
      emit({ type: "error", message: `CloudSploit failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const failures = results.filter((entry) => String(entry.result ?? "").toUpperCase() === "FAIL");
    emit({
      type: "result",
      summary: `CloudSploit ran ${results.length} checks, ${failures.length} failed.`,
      data: {
        target,
        total: results.length,
        failures: failures.length,
        results: results.slice(0, 100).map((entry) => ({ plugin: entry.plugin ?? "", resource: entry.resource ?? "", region: entry.region ?? "", result: entry.result ?? "" })),
      },
    });
    emit({ type: "done", summary: `CloudSploit finished: ${failures.length} failures.` });
  });
});
