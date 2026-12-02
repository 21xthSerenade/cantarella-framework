let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  lookup(String(request.target ?? ""), emit).catch((error) => {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  });
});

async function lookup(target, emit) {
  const base = (process.env.CANTA_URLHAUS_API_URL ?? "https://urlhaus-api.abuse.ch/v1/url/").replace(/\/$/, "");
  const url = `${base}/`;
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: `url=${encodeURIComponent(target)}`,
    });
  } catch (error) {
    throw new Error(`URLhaus lookup failed: cannot reach ${base}: ${error.message}`);
  }
  if (!response.ok) {
    throw new Error(`URLhaus lookup failed: HTTP ${response.status} for ${target}.`);
  }
  const report = await response.json();
  if (report.query_status === "invalid_url") {
    throw new Error(`URLhaus lookup failed: invalid URL ${target}.`);
  }
  const listed = report.query_status === "ok";
  emit({
    type: "result",
    summary: listed ? `${target} is listed on URLhaus as ${report.threat ?? "malicious"}.` : `${target} is not listed on URLhaus.`,
    data: { target, listed, threat: report.threat ?? null, query_status: report.query_status ?? "" },
  });
  emit({ type: "done", summary: listed ? "URLhaus lookup finished: listed." : "URLhaus lookup finished: not listed." });
}
