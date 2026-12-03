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
    emit({ type: "done", summary: `BloodHound import finished: ${result.data.total} ${result.data.type}.` });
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
    throw new Error(`Cannot read BloodHound export file: ${target}.`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid BloodHound export file: ${target} is not valid JSON.`);
  }
  const data = Array.isArray(parsed.data) ? parsed.data : [];
  const type = parsed.meta?.type ?? "objects";
  const names = [];
  for (const entry of data) {
    const name = entry.properties?.name ?? entry.name ?? "";
    if (name) names.push(name);
  }
  return {
    summary: `BloodHound import read ${data.length} ${type} from ${target}.`,
    data: { source: target, type, total: data.length, names: names.slice(0, 100) },
  };
}
