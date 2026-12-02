let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const url = /^https?:\/\//.test(request.target ?? "") ? request.target : `https://${request.target}`;
  try {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(8000) });
    const checks = [
      "strict-transport-security",
      "content-security-policy",
      "x-content-type-options",
      "x-frame-options",
      "referrer-policy",
      "permissions-policy",
    ];
    const present = {};
    const missing = [];
    for (const header of checks) {
      const value = response.headers.get(header);
      if (value) present[header] = value;
      else missing.push(header);
    }
    if (missing.length) {
      emit({
        type: "finding",
        title: "Missing HTTP security headers",
        severity: "low",
        description: `Missing: ${missing.join(", ")}.`,
      });
    }
    emit({
      type: "result",
      summary: `${url} returned HTTP ${response.status}; ${checks.length - missing.length}/${checks.length} security headers present.`,
      data: { url, status: response.status, present, missing },
    });
    emit({ type: "done", summary: `Header check finished for ${url}.` });
  } catch (error) {
    emit({ type: "error", message: `Could not fetch ${url}: ${error.message}` });
    process.exitCode = 1;
  }
});
