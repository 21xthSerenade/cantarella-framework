import { readFileSync } from "node:fs";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const result = importNessus(String(request.target ?? ""));
    emit({ type: "result", summary: result.summary, data: result.data });
    emit({ type: "done", summary: `Nessus import finished: ${result.data.total} findings.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

const SEVERITY_NAMES = { 0: "info", 1: "low", 2: "medium", 3: "high", 4: "critical" };

function importNessus(target) {
  let raw;
  try {
    raw = readFileSync(target, "utf8");
  } catch {
    throw new Error(`Cannot read file: ${target}.`);
  }
  const hosts = new Set();
  const findings = [];
  const hostBlocks = raw.match(/<ReportHost[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/ReportHost>/g) ?? [];
  if (!hostBlocks.length) throw new Error(`Invalid input: no Nessus ReportHost entries found in ${target}.`);
  for (const block of hostBlocks) {
    const hostMatch = block.match(/<ReportHost[^>]*name="([^"]+)"/);
    const host = hostMatch ? hostMatch[1] : "";
    if (host) hosts.add(host);
    const items = block.match(/<ReportItem[^>]*>([\s\S]*?)<\/ReportItem>/g) ?? [];
    for (const item of items) {
      const attrs = item.match(/<ReportItem([^>]*)>/);
      const attrText = attrs ? attrs[1] : "";
      const getAttr = (name) => {
        const found = attrText.match(new RegExp(`${name}="([^"]*)"`));
        return found ? found[1] : "";
      };
      const severity = Number(getAttr("severity") || 0);
      findings.push({
        host,
        port: getAttr("port"),
        plugin_id: getAttr("pluginID"),
        severity: SEVERITY_NAMES[severity] ?? "unknown",
        plugin_name: getAttr("pluginName"),
      });
    }
  }
  const bySeverity = {};
  for (const finding of findings) {
    bySeverity[finding.severity] = (bySeverity[finding.severity] ?? 0) + 1;
  }
  return {
    summary: `Nessus import found ${findings.length} findings across ${hosts.size} hosts.`,
    data: { file: target, hosts: [...hosts], total: findings.length, by_severity: bySeverity, findings: findings.slice(0, 200) },
  };
}
