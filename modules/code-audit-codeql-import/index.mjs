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
    emit({ type: "done", summary: `CodeQL import finished: ${result.data.issues.length} issues.` });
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
    throw new Error(`Cannot read CodeQL SARIF file: ${target}.`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid CodeQL SARIF file: ${target} is not valid JSON.`);
  }
  const runs = Array.isArray(parsed.runs) ? parsed.runs : [];
  const results = runs.length > 0 && Array.isArray(runs[0].results) ? runs[0].results : [];
  const issues = [];
  for (const entry of results) {
    issues.push({
      rule: entry.ruleId ?? "",
      level: entry.level ?? "",
      message: entry.message?.text ?? "",
    });
  }
  return {
    summary: `CodeQL import read ${issues.length} issues from ${target}.`,
    data: { source: target, issues: issues.slice(0, 100) },
  };
}
