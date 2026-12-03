import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("syft", [target, "-o", "json"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Syft failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    let packages = [];
    try {
      const parsed = JSON.parse(plain.trim());
      const artifacts = Array.isArray(parsed.artifacts) ? parsed.artifacts : [];
      for (const artifact of artifacts) {
        packages.push({ name: artifact.name ?? "", version: artifact.version ?? "", type: artifact.type ?? "" });
      }
    } catch {
      packages = [];
    }
    if (code !== 0 && !packages.length && !plain.trim()) {
      emit({ type: "error", message: `Syft failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Syft found ${packages.length} packages in ${target}.`,
      data: { target, packages: packages.slice(0, 100) },
    });
    emit({ type: "done", summary: `Syft finished: ${packages.length} packages.` });
  });
});
