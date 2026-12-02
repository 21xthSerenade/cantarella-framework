import { readFile } from "node:fs/promises";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const text = await readFile(request.target, "utf8");
    const lines = text.split("\n").filter(Boolean);
    const ips = new Map();
    let failedLogins = 0;
    let successfulLogins = 0;
    for (const line of lines) {
      for (const match of line.matchAll(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g)) {
        ips.set(match[0], (ips.get(match[0]) ?? 0) + 1);
      }
      if (/failed password|authentication failure|login failed/i.test(line)) failedLogins += 1;
      if (/accepted password|login successful|session opened/i.test(line)) successfulLogins += 1;
    }
    const topIps = [...ips.entries()]
      .map(([ip, count]) => ({ ip, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20);
    if (failedLogins >= 10) {
      emit({
        type: "finding",
        title: "Repeated failed logins in log file",
        severity: "medium",
        description: `${failedLogins} failed login events were found.`,
      });
    }
    emit({
      type: "result",
      summary: `Analyzed ${lines.length} log lines: ${failedLogins} failed logins, ${successfulLogins} successful logins, ${ips.size} source IPs.`,
      data: { lines: lines.length, failed_logins: failedLogins, successful_logins: successfulLogins, top_ips: topIps },
    });
    emit({ type: "done", summary: `Log analysis finished: ${failedLogins} failed logins, ${successfulLogins} successful logins.` });
  } catch (error) {
    emit({ type: "error", message: `Could not read log file: ${error.message}` });
    process.exitCode = 1;
  }
});
