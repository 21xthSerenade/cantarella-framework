import { readFileSync } from "node:fs";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const result = importOpenvas(String(request.target ?? ""));
    emit({ type: "result", summary: result.summary, data: result.data });
    emit({ type: "done", summary: `OpenVAS import finished: ${result.data.total} findings.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

function severityName(score) {
  if (score >= 9) return "critical";
  if (score >= 7) return "high";
  if (score >= 4) return "medium";
  if (score > 0) return "low";
  return "info";
}

function importOpenvas(target) {
  let raw;
  try {
    raw = readFileSync(target, "utf8");
  } catch {
    throw new Error(`Cannot read file: ${target}.`);
  }
  const hosts = new Set();
  const findings = [];
  const resultBlocks = raw.match(/<result[^>]*>([\s\S]*?)<\/result>/g) ?? [];
  if (!resultBlocks.length) throw new Error(`Invalid input: no OpenVAS result entries found in ${target}.`);
  for (const block of resultBlocks) {
    const get = (tag) => {
      const found = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
      return found ? found[1].trim() : "";
    };
    const host = get("host");
    const severity = Number(get("severity") || 0);
    const nvtName = block.match(/<nvt[^>]*>([\s\S]*?)<\/nvt>/);
    let name = "";
    if (nvtName) {
      const nameMatch = nvtName[1].match(/<name>([\s\S]*?)<\/name>/);
      name = nameMatch ? nameMatch[1].trim() : "";
    }
    if (host) hosts.add(host);
    findings.push({ host, port: get("port"), severity: severityName(severity), score: severity, name });
  }
  const bySeverity = {};
  for (const finding of findings) {
    bySeverity[finding.severity] = (bySeverity[finding.severity] ?? 0) + 1;
  }
  return {
    summary: `OpenVAS import found ${findings.length} findings across ${hosts.size} hosts.`,
    data: { file: target, hosts: [...hosts], total: findings.length, by_severity: bySeverity, findings: findings.slice(0, 200) },
  };
}
