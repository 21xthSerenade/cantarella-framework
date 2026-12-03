import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("grype", [target, "-o", "json"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Grype failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    let vulnerabilities = [];
    try {
      const parsed = JSON.parse(plain.trim());
      const matches = Array.isArray(parsed.matches) ? parsed.matches : [];
      for (const match of matches) {
        vulnerabilities.push({
          id: match.vulnerability?.id ?? "",
          severity: match.vulnerability?.severity ?? "",
          package: match.artifact?.name ?? "",
          version: match.artifact?.version ?? "",
        });
      }
    } catch {
      vulnerabilities = [];
    }
    if (code !== 0 && !vulnerabilities.length && !plain.trim()) {
      emit({ type: "error", message: `Grype failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Grype found ${vulnerabilities.length} vulnerabilities in ${target}.`,
      data: { target, vulnerabilities: vulnerabilities.slice(0, 100) },
    });
    emit({ type: "done", summary: `Grype finished: ${vulnerabilities.length} vulnerabilities.` });
  });
});
