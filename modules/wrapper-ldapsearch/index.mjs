import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("ldapsearch", ["-x", "-H", `ldap://${target}`, "-b", "", "-s", "base", "(objectclass=*)"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `ldapsearch failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const attributes = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith("#")) continue;
      const match = trimmed.match(/^([a-zA-Z][a-zA-Z0-9-]*):\s*(.*)$/);
      if (!match) continue;
      if (match[1] === "search" || match[1] === "result" || match[1] === "dn") continue;
      attributes.push({ key: match[1], value: match[2].trim() });
    }
    if (code !== 0 && !attributes.length) {
      emit({ type: "error", message: `ldapsearch failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `ldapsearch returned ${attributes.length} rootDSE attributes for ${target}.`,
      data: { target, attributes: attributes.slice(0, 100) },
    });
    emit({ type: "done", summary: `ldapsearch finished: ${attributes.length} attributes.` });
  });
});
