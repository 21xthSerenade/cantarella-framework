import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const args = ["--url", target, "--no-update", "--format", "json"];
  const apiToken = String(request.options?.api_token ?? "").trim();
  if (apiToken) args.push("--api-token", apiToken);
  const child = spawn("wpscan", args, { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `WPScan failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    let report = null;
    try {
      report = JSON.parse(stdout);
    } catch {
      report = null;
    }
    const vulnerabilities = [];
    const plugins = [];
    if (report) {
      const collect = (component, entry) => {
        if (!entry || !Array.isArray(entry.vulnerabilities)) return;
        for (const vuln of entry.vulnerabilities) {
          vulnerabilities.push({ component, title: vuln.title ?? "", fixed_in: vuln.fixed_in ?? "" });
        }
      };
      collect("wordpress", report.version);
      collect("theme", report.main_theme);
      if (report.plugins && typeof report.plugins === "object") {
        for (const [slug, entry] of Object.entries(report.plugins)) {
          plugins.push(slug);
          collect(`plugin:${slug}`, entry);
        }
      }
    }
    if (code !== 0 && !vulnerabilities.length && !report) {
      emit({ type: "error", message: `WPScan failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `WPScan found ${vulnerabilities.length} vulnerabilities on ${target}.`,
      data: { target, version: report?.version?.number ?? "", plugins, vulnerabilities: vulnerabilities.slice(0, 100) },
    });
    emit({ type: "done", summary: `WPScan finished: ${vulnerabilities.length} vulnerabilities.` });
  });
});
