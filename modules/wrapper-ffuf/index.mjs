import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const wordlist = String(request.options?.wordlist ?? "/usr/share/wordlists/dirb/common.txt");
  const child = spawn("ffuf", ["-u", target, "-w", wordlist, "-json", "-s"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `ffuf failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let results = [];
    try {
      results = (JSON.parse(stdout).results ?? []).map((item) => ({ url: item.url, status: item.status, length: item.length }));
    } catch {}
    if (code !== 0 && !results.length) {
      emit({ type: "error", message: `ffuf failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({ type: "result", summary: `ffuf found ${results.length} results for ${target}.`, data: { target, wordlist, results } });
    emit({ type: "done", summary: "ffuf scan finished." });
  });
});
