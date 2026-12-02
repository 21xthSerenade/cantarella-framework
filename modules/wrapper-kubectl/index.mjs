import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("kubectl", ["get", "pods", "--all-namespaces", "-o", "json"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `kubectl failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let report = null;
    try {
      report = JSON.parse(stdout);
    } catch {
      report = null;
    }
    const items = Array.isArray(report?.items) ? report.items : [];
    if (code !== 0 && !report) {
      emit({ type: "error", message: `kubectl failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const byNamespace = {};
    const byPhase = {};
    for (const item of items) {
      const namespace = item.metadata?.namespace ?? "unknown";
      const phase = item.status?.phase ?? "unknown";
      byNamespace[namespace] = (byNamespace[namespace] ?? 0) + 1;
      byPhase[phase] = (byPhase[phase] ?? 0) + 1;
    }
    emit({
      type: "result",
      summary: `kubectl found ${items.length} pods across ${Object.keys(byNamespace).length} namespaces.`,
      data: { target, pods: items.length, by_namespace: byNamespace, by_phase: byPhase },
    });
    emit({ type: "done", summary: `kubectl finished: ${items.length} pods.` });
  });
});
