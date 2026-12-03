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
    emit({ type: "done", summary: `Qualys import finished: ${result.data.vulnerabilities.length} vulnerabilities.` });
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
    throw new Error(`Cannot read Qualys report file: ${target}.`);
  }
  const hosts = [];
  const ipMatches = raw.match(/<IP>([\s\S]*?)<\/IP>/g) ?? [];
  for (const ipMatch of ipMatches) {
    const value = ipMatch.replace(/<\/?IP>/g, "").trim();
    if (value) hosts.push(value);
  }
  const vulnerabilities = [];
  const blocks = raw.match(/<VULN_INFO>[\s\S]*?<\/VULN_INFO>/g) ?? [];
  for (const block of blocks) {
    vulnerabilities.push({ qid: field(block, "QID"), severity: field(block, "SEVERITY") });
  }
  return {
    summary: `Qualys import read ${hosts.length} hosts and ${vulnerabilities.length} vulnerabilities from ${target}.`,
    data: { source: target, hosts, vulnerabilities: vulnerabilities.slice(0, 100) },
  };
}
