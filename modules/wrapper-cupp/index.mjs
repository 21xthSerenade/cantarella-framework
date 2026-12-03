import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const name = String(request.options?.name ?? "");
  const surname = String(request.options?.surname ?? "");
  const birthdate = String(request.options?.birthdate ?? "");
  const child = spawn("cupp", ["-i"], { stdio: ["pipe", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `CUPP failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    let wordlist = "";
    let count = 0;
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const fileMatch = trimmed.match(/Saving dictionary to\s+(\S+)/i);
      if (fileMatch) wordlist = fileMatch[1];
      const countMatch = trimmed.match(/(\d+)\s+words/i);
      if (countMatch) count = Number(countMatch[1]);
    }
    if (code !== 0 && !wordlist && !plain.trim()) {
      emit({ type: "error", message: `CUPP failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: wordlist ? `CUPP built a wordlist with ${count} words: ${wordlist}.` : "CUPP built no wordlist.",
      data: { target, name, surname, birthdate, wordlist, count },
    });
    emit({ type: "done", summary: wordlist ? `CUPP finished: ${count} words.` : "CUPP finished: no wordlist." });
  });
  child.stdin.write(`${name}\n${surname}\n${birthdate}\n\n\n\n\n\n`);
  child.stdin.end();
});
