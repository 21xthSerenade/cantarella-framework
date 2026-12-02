import { spawn } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  run(request, target, emit).catch((error) => {
    emit({ type: "error", message: `JADX failed: ${error.message}` });
    process.exitCode = 1;
  });
});

async function run(request, target, emit) {
  const outDir = await mkdtemp(join(tmpdir(), "cantarella-jadx-"));
  try {
    const child = spawn("jadx", ["-d", outDir, target], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    const code = await new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    const javaFiles = [];
    try {
      const entries = await readdir(outDir, { recursive: true });
      for (const entry of entries) {
        if (typeof entry === "string" && entry.endsWith(".java")) javaFiles.push(entry);
      }
    } catch {
      // No output directory means JADX produced nothing.
    }
    if (code !== 0 && !javaFiles.length) {
      emit({ type: "error", message: `JADX failed: ${stderr.trim() || stdout.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `JADX decompiled ${target} into ${javaFiles.length} Java sources.`,
      data: { target, java_files: javaFiles.length, samples: javaFiles.slice(0, 20) },
    });
    emit({ type: "done", summary: `JADX finished: ${javaFiles.length} Java sources.` });
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}
