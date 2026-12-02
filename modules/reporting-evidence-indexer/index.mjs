import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? ".");
  const files = [];
  async function walk(entry) {
    const info = await stat(entry);
    if (info.isDirectory()) {
      if (["node_modules", ".git", ".cantarella"].includes(path.basename(entry))) return;
      for (const child of await readdir(entry)) await walk(path.join(entry, child));
      return;
    }
    const data = await readFile(entry);
    files.push({
      file: entry,
      size_bytes: info.size,
      modified_at: info.mtime.toISOString(),
      sha256: createHash("sha256").update(data).digest("hex"),
    });
  }
  try {
    await walk(target);
    files.sort((a, b) => a.file.localeCompare(b.file));
    emit({
      type: "result",
      summary: `Indexed ${files.length} evidence files under ${target}.`,
      data: { target, files: files.slice(0, 500), total_files: files.length },
    });
    emit({ type: "done", summary: "Evidence indexing finished." });
  } catch (error) {
    emit({ type: "error", message: `Evidence indexing failed: ${error.message}` });
    process.exitCode = 1;
  }
});
