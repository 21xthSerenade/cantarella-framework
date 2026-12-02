import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("shellcheck", ["--format=json", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `ShellCheck failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let report = null;
    try {
      report = JSON.parse(stdout);
    } catch {
      report = null;
    }
    const comments = [];
    const raw = Array.isArray(report?.comments) ? report.comments : [];
    for (const comment of raw) {
      comments.push({ line: comment.line ?? null, column: comment.column ?? null, level: comment.level ?? "", code: comment.code ?? "", message: comment.message ?? "" });
    }
    if (code !== 0 && !comments.length && !report) {
      emit({ type: "error", message: `ShellCheck failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const byLevel = {};
    for (const comment of comments) {
      byLevel[comment.level] = (byLevel[comment.level] ?? 0) + 1;
    }
    emit({
      type: "result",
      summary: `ShellCheck found ${comments.length} comments in ${target}.`,
      data: { target, total: comments.length, by_level: byLevel, comments: comments.slice(0, 100) },
    });
    emit({ type: "done", summary: `ShellCheck finished: ${comments.length} comments.` });
  });
});
