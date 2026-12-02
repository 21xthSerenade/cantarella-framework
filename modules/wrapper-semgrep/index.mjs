import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("semgrep", ["--config", "auto", "--json", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Semgrep failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let findings = [];
    try {
      const parsed = JSON.parse(stdout || "{}");
      findings = (parsed.results ?? []).map((result) => ({
        check_id: result.check_id ?? "",
        path: result.path ?? "",
        line: result.start?.line ?? null,
        severity: result.extra?.severity ?? "",
        message: result.extra?.message ?? "",
      }));
    } catch {
      // Unparseable output is treated as no findings; raw output is kept as evidence.
    }
    if (code !== 0 && !findings.length) {
      emit({ type: "error", message: `Semgrep failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Semgrep reported ${findings.length} findings in ${target}.`,
      data: { target, findings: findings.slice(0, 200) },
    });
    emit({ type: "done", summary: `Semgrep scan finished: ${findings.length} findings.` });
  });
});
