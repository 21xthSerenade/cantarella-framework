import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("trufflehog", ["filesystem", target, "--json"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `TruffleHog failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const secrets = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed);
        if (!parsed.DetectorName) continue;
        secrets.push({
          detector: parsed.DetectorName,
          verified: Boolean(parsed.Verified),
          file: parsed.SourceMetadata?.Data?.Filesystem?.file ?? "",
        });
      } catch {
        // not a JSON line, skip
      }
    }
    if (code !== 0 && !secrets.length && !plain.trim()) {
      emit({ type: "error", message: `TruffleHog failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: secrets.length ? `TruffleHog found ${secrets.length} secrets in ${target}.` : `TruffleHog found no secrets in ${target}.`,
      data: { target, secrets: secrets.slice(0, 100) },
    });
    emit({ type: "done", summary: secrets.length ? `TruffleHog finished: ${secrets.length} secrets.` : "TruffleHog finished: no secrets." });
  });
});
