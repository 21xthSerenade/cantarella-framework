import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("exiftool", ["-json", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `ExifTool failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let tags = null;
    try {
      const parsed = JSON.parse(stdout || "[]");
      tags = Array.isArray(parsed) && parsed.length ? parsed[0] : null;
    } catch {
      tags = null;
    }
    if (code !== 0 || !tags) {
      emit({ type: "error", message: `ExifTool failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const { SourceFile, ...rest } = tags;
    const tagCount = Object.keys(rest).length;
    emit({
      type: "result",
      summary: `ExifTool reported ${tagCount} tags for ${SourceFile ?? target}.`,
      data: { source_file: SourceFile ?? target, tags: rest },
    });
    emit({ type: "done", summary: `ExifTool finished: ${tagCount} tags.` });
  });
});
