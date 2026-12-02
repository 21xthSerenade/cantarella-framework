import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const iface = String(request.options?.interface ?? "wlan0mon");
  const child = spawn("hcxdumptool", ["-i", iface, "--enable_status=1"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `hcxdumptool failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const captures = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/PMKID|EAPOL/i.test(trimmed)) captures.push(trimmed);
    }
    if (code !== 0 && !captures.length && !plain.trim()) {
      emit({ type: "error", message: `hcxdumptool failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `hcxdumptool captured ${captures.length} handshakes on ${iface}.`,
      data: { target, interface: iface, captures: captures.slice(0, 100) },
    });
    emit({ type: "done", summary: `hcxdumptool finished: ${captures.length} captures.` });
  });
});
