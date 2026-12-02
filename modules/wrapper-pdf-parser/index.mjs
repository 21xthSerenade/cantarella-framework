import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("pdf-parser.py", [target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `pdf-parser failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    let objects = 0;
    const suspicious = new Set();
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/^obj\s+\d+\s+\d+/.test(trimmed)) objects += 1;
      for (const keyword of ["/JS", "/JavaScript", "/EmbeddedFile", "/Launch", "/OpenAction", "/AA"]) {
        if (trimmed.includes(keyword)) suspicious.add(keyword);
      }
    }
    if (code !== 0 && objects === 0) {
      emit({ type: "error", message: `pdf-parser failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `pdf-parser found ${objects} objects and ${suspicious.size} suspicious entries in ${target}.`,
      data: { target, objects, suspicious: [...suspicious] },
    });
    emit({ type: "done", summary: `pdf-parser finished: ${objects} objects.` });
  });
});
