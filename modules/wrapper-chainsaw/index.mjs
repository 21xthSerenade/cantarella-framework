import { spawn } from "node:child_process";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const dir = await mkdtemp(join(tmpdir(), "cantarella-chainsaw-"));
  const child = spawn("chainsaw", ["hunt", target, "--output", dir, "--json"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Chainsaw failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", async (code) => {
    const detections = [];
    try {
      const files = await readdir(dir);
      for (const file of files) {
        if (!file.endsWith(".json")) continue;
        try {
          const parsed = JSON.parse(await readFile(join(dir, file), "utf8"));
          const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.detections) ? parsed.detections : [];
          for (const entry of list) {
            detections.push({ name: entry.name ?? entry.title ?? "", level: entry.level ?? "" });
          }
        } catch {
          // not parseable, skip
        }
      }
    } catch {
      // no output dir, keep empty
    }
    if (code !== 0 && !detections.length) {
      emit({ type: "error", message: `Chainsaw failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Chainsaw found ${detections.length} detections in ${target}.`,
      data: { target, detections: detections.slice(0, 100) },
    });
    emit({ type: "done", summary: `Chainsaw finished: ${detections.length} detections.` });
  });
});
