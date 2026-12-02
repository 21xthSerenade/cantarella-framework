import { readFile } from "node:fs/promises";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const text = await readFile(request.target, "utf8");
    const unique = (pattern) => [...new Set(text.match(pattern) ?? [])].sort();
    const indicators = {
      ipv4: unique(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g),
      urls: unique(/https?:\/\/[^\s"'<>]+/g),
      emails: unique(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi),
      sha256: unique(/\b[a-f0-9]{64}\b/gi),
      sha1: unique(/\b[a-f0-9]{40}\b/gi),
      md5: unique(/\b[a-f0-9]{32}\b/gi),
      domains: unique(/\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|co|id|dev|app|xyz|info|me)\b/gi),
    };
    const total = Object.values(indicators).reduce((sum, values) => sum + values.length, 0);
    emit({
      type: "result",
      summary: `Extracted ${total} indicators from ${request.target}.`,
      data: { indicators },
    });
    emit({ type: "done", summary: "IOC extraction finished." });
  } catch (error) {
    emit({ type: "error", message: `Could not read file: ${error.message}` });
    process.exitCode = 1;
  }
});
