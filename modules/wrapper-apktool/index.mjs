import { spawn } from "node:child_process";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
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
    emit({ type: "error", message: `Apktool failed: ${error.message}` });
    process.exitCode = 1;
  });
});

async function run(request, target, emit) {
  const outDir = await mkdtemp(join(tmpdir(), "cantarella-apktool-"));
  try {
    const child = spawn("apktool", ["d", target, "-o", outDir, "-f"], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    const code = await new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    let entries = [];
    try {
      entries = await readdir(outDir, { recursive: true });
    } catch {
      entries = [];
    }
    const fileList = [];
    for (const entry of entries) {
      if (typeof entry !== "string") continue;
      try {
        if ((await stat(join(outDir, entry))).isFile()) fileList.push(entry);
      } catch {
        // Entry disappeared; skip it.
      }
    }
    const manifest = fileList.some((entry) => entry.endsWith("AndroidManifest.xml"));
    if (code !== 0 && !fileList.length) {
      emit({ type: "error", message: `Apktool failed: ${stderr.trim() || stdout.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Apktool decoded ${target} into ${fileList.length} files.`,
      data: { target, files: fileList.length, manifest, samples: fileList.slice(0, 20) },
    });
    emit({ type: "done", summary: `Apktool finished: ${fileList.length} files.` });
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}
