import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("nuclei", ["-u", target, "-silent", "-jsonl"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Nuclei failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const findings = [];
    for (const line of stdout.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const item = JSON.parse(trimmed);
        findings.push({
          template_id: item.templateID ?? item.templateId ?? "",
          name: item.info?.name ?? "",
          severity: item.info?.severity ?? "",
          host: item.host ?? "",
          matched_at: item["matched-at"] ?? "",
        });
      } catch {
        // Non-JSON lines are skipped; raw output is kept as evidence.
      }
    }
    if (code !== 0 && !findings.length) {
      emit({ type: "error", message: `Nuclei failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: findings.length
        ? `Nuclei matched ${findings.length} templates for ${target}.`
        : `Nuclei finished for ${target} with no matched templates.`,
      data: { target, findings: findings.slice(0, 200) },
    });
    emit({ type: "done", summary: `Nuclei scan finished: ${findings.length} templates matched.` });
  });
});
