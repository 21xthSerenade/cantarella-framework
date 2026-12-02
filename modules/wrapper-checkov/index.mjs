import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("checkov", ["-d", target, "--framework", "terraform", "--output", "json"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Checkov failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let report = null;
    try {
      report = JSON.parse(stdout);
    } catch {
      report = null;
    }
    const results = report?.results ?? report ?? {};
    const passed = Array.isArray(results.passed_checks) ? results.passed_checks : [];
    const failedRaw = Array.isArray(results.failed_checks) ? results.failed_checks : [];
    const failed = failedRaw.map((check) => ({
      check_id: check.check_id ?? "",
      check_name: check.check_name ?? "",
      file: check.file_path ?? "",
      resource: check.resource ?? "",
    }));
    if (code !== 0 && !passed.length && !failed.length && !report) {
      emit({ type: "error", message: `Checkov failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Checkov reported ${failed.length} failed and ${passed.length} passed checks in ${target}.`,
      data: { target, passed: passed.length, failed: failed.length, failed_checks: failed.slice(0, 100) },
    });
    emit({ type: "done", summary: `Checkov finished: ${failed.length} failed, ${passed.length} passed.` });
  });
});
