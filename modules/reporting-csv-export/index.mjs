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
    emit({ type: "done", summary: `CSV export finished: ${result.data.rows} rows.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

function csvCell(value) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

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
  const lines = ["type,summary,target"];
  let rows = 0;
  for (const event of events) {
    if (event.type !== "result" && event.type !== "error") continue;
    const summary = event.type === "result" ? (event.summary ?? "") : (event.message ?? "");
    const eventTarget = event.data?.target ?? "";
    lines.push([csvCell(event.type), csvCell(summary), csvCell(eventTarget)].join(","));
    rows += 1;
  }
  return {
    summary: `CSV export built: ${rows} rows from ${target}.`,
    data: { source: target, rows, csv: lines.join("\n") },
  };
}
