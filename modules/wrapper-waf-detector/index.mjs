import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("wafw00f", [target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `wafw00f failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    let waf = null;
    const behind = plain.match(/is behind (.+?) WAF/i);
    if (behind) waf = behind[1].trim();
    if (code !== 0 && !waf && !/No WAF/i.test(plain)) {
      emit({ type: "error", message: `wafw00f failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: waf ? `${target} is behind ${waf} WAF.` : `No WAF detected on ${target}.`,
      data: { target, waf, detected: Boolean(waf) },
    });
    emit({ type: "done", summary: waf ? `WAF detected: ${waf}.` : "No WAF detected." });
  });
});
