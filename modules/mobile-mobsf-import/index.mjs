import { readFileSync } from "node:fs";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const result = build(String(request.target ?? ""));
    emit({ type: "result", summary: result.summary, data: result.data });
    emit({ type: "done", summary: `MobSF import finished: ${result.data.findings} findings.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

function build(target) {
  let raw;
  try {
    raw = readFileSync(target, "utf8");
  } catch {
    throw new Error(`Cannot read MobSF report file: ${target}.`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid MobSF report file: ${target} is not valid JSON.`);
  }
  const findings = parsed.findings ?? parsed.results ?? {};
  const count = Array.isArray(findings) ? findings.length : Object.keys(findings).length;
  return {
    summary: `MobSF import read ${parsed.app_name ?? target}: ${count} findings, average CVSS ${parsed.average_cvss ?? "unknown"}.`,
    data: {
      source: target,
      app_name: parsed.app_name ?? "",
      package_name: parsed.package_name ?? "",
      average_cvss: parsed.average_cvss ?? null,
      security_score: parsed.security_score ?? null,
      findings: count,
    },
  };
}
