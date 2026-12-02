import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("chkrootkit", ["-q"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `chkrootkit failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const infected = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/not infected/i.test(trimmed)) continue;
      if (/INFECTED/i.test(trimmed)) infected.push(trimmed);
    }
    if (code !== 0 && !infected.length && !plain.trim()) {
      emit({ type: "error", message: `chkrootkit failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: infected.length ? `chkrootkit found ${infected.length} infected checks.` : "chkrootkit found no infected checks.",
      data: { target, infected: infected.slice(0, 100), clean: infected.length === 0 },
    });
    emit({ type: "done", summary: infected.length ? `chkrootkit finished: ${infected.length} infected checks.` : "chkrootkit finished: clean." });
  });
});
