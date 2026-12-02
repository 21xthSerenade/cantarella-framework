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
    emit({ type: "done", summary: `Markdown report built from ${result.data.source}.` });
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
    throw new Error(`Cannot read results file: ${target}.`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid results file: ${target} is not valid JSON.`);
  }
  const events = Array.isArray(parsed.events) ? parsed.events : [];
  const results = events.filter((event) => event.type === "result");
  const errors = events.filter((event) => event.type === "error");
  const lines = ["# Cantarella Report", "", `Source: ${target}`, "", `Results: ${results.length}`, `Errors: ${errors.length}`, ""];
  if (results.length) {
    lines.push("## Findings", "");
    for (const result of results) {
      lines.push(`- ${result.summary ?? "(no summary)"}`);
    }
    lines.push("");
  }
  if (errors.length) {
    lines.push("## Errors", "");
    for (const error of errors) {
      lines.push(`- ${error.message ?? "(no message)"}`);
    }
    lines.push("");
  }
  const markdown = lines.join("\n");
  return {
    summary: `Markdown report built: ${results.length} results, ${errors.length} errors.`,
    data: { source: target, results: results.length, errors: errors.length, markdown },
  };
}
