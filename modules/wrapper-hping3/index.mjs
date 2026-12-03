import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const port = String(request.options?.port ?? "80");
  const child = spawn("hping3", ["-S", target, "-p", port, "-c", "1"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `hping3 failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const match = plain.match(/flags=(\w+)/);
    const flags = match ? match[1] : "";
    const open = flags.includes("SA");
    if (code !== 0 && !flags && !plain.trim()) {
      emit({ type: "error", message: `hping3 failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: open ? `hping3: ${target}:${port} is open (flags ${flags}).` : `hping3: ${target}:${port} gave flags ${flags || "none"}.`,
      data: { target, port, flags, open },
    });
    emit({ type: "done", summary: open ? `hping3 finished: ${target}:${port} is open.` : `hping3 finished: ${target}:${port} not open.` });
  });
});
