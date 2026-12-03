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
    emit({ type: "done", summary: `Velociraptor import finished: ${result.data.rows} rows.` });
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
    throw new Error(`Cannot read Velociraptor export file: ${target}.`);
  }
  const trimmed = raw.trim();
  if (trimmed.startsWith("[")) {
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error(`Invalid Velociraptor export file: ${target} is not valid JSON.`);
    }
    if (!Array.isArray(parsed)) throw new Error(`Invalid Velociraptor export file: ${target} is not a JSON array.`);
    const columns = parsed.length > 0 ? Object.keys(parsed[0]) : [];
    return {
      summary: `Velociraptor import read ${parsed.length} rows from ${target}.`,
      data: { source: target, format: "json", rows: parsed.length, columns, sample: parsed.slice(0, 5) },
    };
  }
  const lines = trimmed.split("\n").filter((line) => line.trim());
  if (!lines.length) throw new Error(`No rows found in ${target}.`);
  const columns = lines[0].split(",").map((cell) => cell.trim());
  return {
    summary: `Velociraptor import read ${lines.length - 1} rows from ${target}.`,
    data: { source: target, format: "csv", rows: Math.max(0, lines.length - 1), columns },
  };
}
