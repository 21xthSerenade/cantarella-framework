import { spawn } from "node:child_process";
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const dir = await mkdtemp(join(tmpdir(), "cantarella-foremost-"));
  const child = spawn("foremost", ["-i", target, "-o", dir], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Foremost failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", async (code) => {
    const carved = {};
    async function walk(current, depth) {
      if (depth > 2) return;
      let entries;
      try {
        entries = await readdir(current, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = join(current, entry.name);
        if (entry.isDirectory()) {
          await walk(full, depth + 1);
        } else if (entry.isFile()) {
          const type = extname(entry.name).replace(/^\./, "").toLowerCase() || "unknown";
          carved[type] = (carved[type] ?? 0) + 1;
        }
      }
    }
    await walk(dir, 0);
    const total = Object.values(carved).reduce((sum, count) => sum + count, 0);
    if (code !== 0 && !total) {
      emit({ type: "error", message: `Foremost failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Foremost carved ${total} files from ${target}.`,
      data: { target, total, carved },
    });
    emit({ type: "done", summary: `Foremost finished: ${total} files.` });
  });
});
