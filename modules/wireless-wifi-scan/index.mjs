import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const child = spawn("nmcli", ["-t", "-f", "SSID,SIGNAL,SECURITY,CHAN", "dev", "wifi", "list"], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Wi-Fi scan failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    if (code !== 0) {
      emit({ type: "error", message: `Wi-Fi scan failed: ${stderr.trim() || `nmcli exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const networks = stdout
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [ssid, signal, security, channel] = line.split(":");
        return { ssid, signal: Number(signal), security, channel: Number(channel) };
      });
    emit({
      type: "result",
      summary: `Found ${networks.length} nearby Wi-Fi networks.`,
      data: { networks },
    });
    emit({ type: "done", summary: "Wi-Fi scan finished." });
  });
});
