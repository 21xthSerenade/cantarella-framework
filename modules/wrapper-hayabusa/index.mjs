import { spawn } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const dir = await mkdtemp(join(tmpdir(), "cantarella-hayabusa-"));
  const report = join(dir, "timeline.csv");
  const child = spawn("hayabusa", ["csv-timeline", "-d", target, "-o", report], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Hayabusa failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", async (code) => {
    const byLevel = {};
    let events = 0;
    try {
      const raw = await readFile(report, "utf8");
      const lines = raw.split("\n").filter((line) => line.trim());
      if (lines.length > 1) {
        const header = lines[0].split(",").map((cell) => cell.trim().toLowerCase());
        const levelIndex = header.indexOf("level");
        for (const line of lines.slice(1)) {
          const cells = line.split(",");
          const level = levelIndex >= 0 ? (cells[levelIndex] ?? "").trim().toLowerCase() : "";
          if (level) byLevel[level] = (byLevel[level] ?? 0) + 1;
          events += 1;
        }
      }
    } catch {
      // no report file, keep empty
    }
    if (code !== 0 && !events) {
      emit({ type: "error", message: `Hayabusa failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Hayabusa found ${events} timeline events in ${target}.`,
      data: { target, events, by_level: byLevel },
    });
    emit({ type: "done", summary: `Hayabusa finished: ${events} events.` });
  });
});
