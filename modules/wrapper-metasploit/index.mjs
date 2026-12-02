import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const type = String(request.options?.type ?? "exploit");
  const child = spawn("msfconsole", ["-q", "-x", `search type:${type} ${target}; exit`], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Metasploit failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const modules = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      const match = trimmed.match(/^(exploit|auxiliary|post|payload|encoder|evasion|nops)\/(\S+)\s+(.*)$/);
      if (!match) continue;
      modules.push({ module: `${match[1]}/${match[2]}`, description: match[3].trim() });
    }
    if (code !== 0 && !modules.length) {
      emit({ type: "error", message: `Metasploit failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Metasploit found ${modules.length} modules matching ${target}.`,
      data: { target, type, modules: modules.slice(0, 100) },
    });
    emit({ type: "done", summary: `Metasploit search finished: ${modules.length} modules.` });
  });
});
