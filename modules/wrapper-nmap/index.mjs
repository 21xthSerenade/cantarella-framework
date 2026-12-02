import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = request.target;
  if (!target) {
    emit({ type: "error", message: "A target host is required." });
    process.exitCode = 1;
    return;
  }
  const ports = String(request.options?.ports ?? "22,80,443");
  emit({ type: "progress", message: `Running Nmap against ${target}.`, percent: 10 });
  const child = spawn("nmap", ["-Pn", "-p", ports, "-oX", "-", target], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({
      type: "error",
      message:
        error.code === "ENOENT"
          ? "Nmap is not installed. Install it with your system package manager, then run canta doctor."
          : `Could not run Nmap: ${error.message}`,
    });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    if (code !== 0) {
      emit({ type: "error", message: `Nmap exited with code ${code}. ${stderr.trim()}`.trim() });
      process.exitCode = 1;
      return;
    }
    const open = [];
    const pattern = /<port protocol="([^"]+)" portid="(\d+)"><state state="open"[^>]*\/>(?:<service name="([^"]*)")?/g;
    for (const match of stdout.matchAll(pattern)) {
      open.push({ protocol: match[1], port: Number(match[2]), service: match[3] ?? "" });
    }
    emit({
      type: "result",
      summary: open.length
        ? `Nmap found open ports on ${target}: ${open.map((item) => item.port).join(", ")}.`
        : `Nmap found no open ports on ${target}.`,
      data: { target, open_ports: open },
    });
    emit({ type: "done", summary: `Nmap scan finished for ${target}: ${open.length} open.` });
  });
});
