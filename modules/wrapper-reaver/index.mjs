import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const iface = String(request.options?.interface ?? "wlan0mon");
  const child = spawn("reaver", ["-i", iface, "-b", target, "-vv"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Reaver failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const pinMatch = plain.match(/WPS PIN:\s*'(\d+)'/);
    const pskMatch = plain.match(/WPA PSK:\s*'([^']+)'/);
    const ssidMatch = plain.match(/AP SSID:\s*'([^']+)'/);
    const psk = pskMatch ? pskMatch[1] : null;
    const pin = pinMatch ? pinMatch[1] : null;
    if (code !== 0 && !psk && !pin) {
      emit({ type: "error", message: `Reaver failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: psk ? `Reaver recovered the PSK for ${ssidMatch ? ssidMatch[1] : target}.` : `Reaver did not recover the PSK for ${target}.`,
      data: { target, ssid: ssidMatch ? ssidMatch[1] : null, pin, psk, cracked: Boolean(psk) },
    });
    emit({ type: "done", summary: psk ? "Reaver finished: PSK recovered." : "Reaver finished: PSK not recovered." });
  });
});
