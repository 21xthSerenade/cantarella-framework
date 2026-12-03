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
    emit({ type: "done", summary: `Burp import finished: ${result.data.issues.length} issues.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

function field(block, tag) {
  const match = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return match ? match[1].trim() : "";
}

function build(target) {
  let raw;
  try {
    raw = readFileSync(target, "utf8");
  } catch {
    throw new Error(`Cannot read Burp export file: ${target}.`);
  }
  const issues = [];
  const blocks = raw.match(/<issue>[\s\S]*?<\/issue>/g) ?? [];
  for (const block of blocks) {
    issues.push({
      name: field(block, "name"),
      severity: field(block, "severity"),
      host: field(block, "host"),
      path: field(block, "path"),
    });
  }
  return {
    summary: `Burp import read ${issues.length} issues from ${target}.`,
    data: { source: target, issues: issues.slice(0, 100) },
  };
}
