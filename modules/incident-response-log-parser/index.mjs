import { readFileSync } from "node:fs";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const result = parseLog(String(request.target ?? ""));
    emit({ type: "result", summary: result.summary, data: result.data });
    emit({ type: "done", summary: `Log parsing finished: ${result.data.total} entries.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

function parseLog(target) {
  let raw;
  try {
    raw = readFileSync(target, "utf8");
  } catch {
    throw new Error(`Cannot read log file: ${target}.`);
  }
  const entries = [];
  const byStatus = { "2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0, other: 0 };
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^(\S+) \S+ \S+ \[([^\]]+)\] "(\S+) (\S+) [^"]*" (\d{3}) (\S+)/);
    if (!match) continue;
    const status = Number(match[5]);
    const bucket = status >= 200 && status < 300 ? "2xx" : status >= 300 && status < 400 ? "3xx" : status >= 400 && status < 500 ? "4xx" : status >= 500 && status < 600 ? "5xx" : "other";
    byStatus[bucket] += 1;
    entries.push({ ip: match[1], time: match[2], method: match[3], path: match[4], status, size: match[6] === "-" ? null : Number(match[6]) });
  }
  return {
    summary: `Parsed ${entries.length} log entries from ${target}.`,
    data: { file: target, total: entries.length, by_status: byStatus, entries: entries.slice(0, 200) },
  };
}
