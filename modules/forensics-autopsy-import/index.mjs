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
    emit({ type: "done", summary: `Autopsy import finished: ${result.data.sections.length} sections.` });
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
    throw new Error(`Cannot read Autopsy report file: ${target}.`);
  }
  const sections = [];
  const parts = raw.split(/<h2[^>]*>/i);
  for (let index = 1; index < parts.length; index += 1) {
    const part = parts[index];
    const name = part.split("</h2>")[0].replace(/<[^>]+>/g, "").trim();
    const rows = (part.match(/<tr>/gi) ?? []).length;
    if (name) sections.push({ name, artifacts: rows });
  }
  if (!sections.length) {
    throw new Error(`No report sections found in ${target}.`);
  }
  const total = sections.reduce((sum, section) => sum + section.artifacts, 0);
  return {
    summary: `Autopsy import read ${total} artifacts across ${sections.length} sections from ${target}.`,
    data: { source: target, total, sections },
  };
}
