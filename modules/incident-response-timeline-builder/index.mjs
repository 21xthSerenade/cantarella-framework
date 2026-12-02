import { readFile } from "node:fs/promises";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const lines = (await readFile(request.target, "utf8")).split("\n").filter(Boolean);
    const events = [];
    for (const line of lines) {
      const match = line.match(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?/);
      if (!match) continue;
      const time = new Date(match[0].replace(" ", "T"));
      if (!Number.isNaN(time.getTime())) events.push({ time: time.toISOString(), event: line.trim().slice(0, 240) });
    }
    events.sort((a, b) => a.time.localeCompare(b.time));
    emit({
      type: "result",
      summary: `Built a timeline with ${events.length} timestamped events from ${request.target}.`,
      data: { file: request.target, events: events.slice(0, 200), total_events: events.length },
    });
    emit({ type: "done", summary: "Timeline build finished." });
  } catch (error) {
    emit({ type: "error", message: `Timeline build failed: ${error.message}` });
    process.exitCode = 1;
  }
});
