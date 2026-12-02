import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const username = String(request.target ?? "");
  const child = spawn("sherlock", [username, "--print-found", "--no-color", "--timeout", "10"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Sherlock failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const accounts = [];
    for (const line of stdout.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("[+]")) continue;
      const body = trimmed.slice(3).trim();
      const separator = body.indexOf(":");
      if (separator === -1) continue;
      accounts.push({ site: body.slice(0, separator).trim(), url: body.slice(separator + 1).trim() });
    }
    if (code !== 0 && !accounts.length) {
      emit({ type: "error", message: `Sherlock failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: accounts.length
        ? `Sherlock found ${accounts.length} accounts for ${username}.`
        : `Sherlock found no accounts for ${username}.`,
      data: { username, accounts: accounts.slice(0, 200) },
    });
    emit({ type: "done", summary: `Sherlock search finished: ${accounts.length} accounts found.` });
  });
});
