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
    emit({ type: "done", summary: `HTML report finished: ${result.data.events} events.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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
  const rows = [];
  let count = 0;
  for (const event of events) {
    if (event.type !== "result" && event.type !== "error") continue;
    const summary = event.type === "result" ? (event.summary ?? "") : (event.message ?? "");
    const eventTarget = event.data?.target ?? "";
    rows.push(`<tr><td>${escapeHtml(event.type)}</td><td>${escapeHtml(summary)}</td><td>${escapeHtml(eventTarget)}</td></tr>`);
    count += 1;
  }
  const moduleId = parsed.module?.id ?? "unknown";
  const html = `<!DOCTYPE html><html><head><title>Cantarella Report</title></head><body><h1>Cantarella Report: ${escapeHtml(moduleId)}</h1><table><tr><th>Type</th><th>Summary</th><th>Target</th></tr>${rows.join("")}</table></body></html>`;
  return {
    summary: `HTML report built: ${count} events from ${target}.`,
    data: { source: target, events: count, html },
  };
}
