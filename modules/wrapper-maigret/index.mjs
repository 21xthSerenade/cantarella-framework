import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("maigret", [target, "--json", "simple"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Maigret failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const accounts = [];
    try {
      const parsed = JSON.parse(plain);
      for (const [site, entry] of Object.entries(parsed)) {
        if (entry && typeof entry === "object" && entry.status === "found") {
          accounts.push({ site, url: entry.url ?? "" });
        }
      }
    } catch {
      for (const line of plain.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const match = trimmed.match(/\[\+\]\s*(\S+):\s*(\S+)/);
        if (match) accounts.push({ site: match[1], url: match[2] });
      }
    }
    if (code !== 0 && !accounts.length) {
      emit({ type: "error", message: `Maigret failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Maigret found ${target} on ${accounts.length} sites.`,
      data: { target, accounts: accounts.slice(0, 100) },
    });
    emit({ type: "done", summary: `Maigret finished: ${accounts.length} accounts.` });
  });
});
