import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("aapt", ["dump", "badging", target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `aapt failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    let packageName = "";
    let versionCode = "";
    let versionName = "";
    let label = "";
    const permissions = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const pkgMatch = trimmed.match(/^package:\s+name='([^']+)'\s+versionCode='([^']+)'\s+versionName='([^']+)'/);
      if (pkgMatch) {
        packageName = pkgMatch[1];
        versionCode = pkgMatch[2];
        versionName = pkgMatch[3];
        continue;
      }
      const labelMatch = trimmed.match(/^application-label:'([^']+)'/);
      if (labelMatch) {
        label = labelMatch[1];
        continue;
      }
      const permMatch = trimmed.match(/^uses-permission:\s+name='([^']+)'/);
      if (permMatch) permissions.push(permMatch[1]);
    }
    if (code !== 0 && !packageName && !plain.trim()) {
      emit({ type: "error", message: `aapt failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `aapt read ${packageName || target} with ${permissions.length} permissions.`,
      data: { target, package: packageName, version_code: versionCode, version_name: versionName, label, permissions },
    });
    emit({ type: "done", summary: `aapt finished: ${packageName || target}.` });
  });
});
