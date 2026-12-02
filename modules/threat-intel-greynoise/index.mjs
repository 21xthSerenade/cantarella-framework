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
  const base = (process.env.CANTA_GREYNOISE_API_URL ?? "https://api.greynoise.io/v3/community").replace(/\/$/, "");
  const url = `${base}/${encodeURIComponent(target)}`;
  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new Error(`GreyNoise lookup failed: cannot reach ${base}: ${error.message}`);
  }
  if (response.status === 404) {
    emit({
      type: "result",
      summary: `${target} is not seen by GreyNoise.`,
      data: { target, noise: false, riot: false, classification: null },
    });
    emit({ type: "done", summary: "GreyNoise lookup finished: not seen." });
    return;
  }
  if (!response.ok) {
    throw new Error(`GreyNoise lookup failed: HTTP ${response.status} for ${target}.`);
  }
  const report = await response.json();
  const noise = report.noise === true;
  const riot = report.riot === true;
  emit({
    type: "result",
    summary: noise ? `${target} is flagged as internet noise by GreyNoise (${report.classification ?? "unknown"}).` : `${target} is not flagged as noise by GreyNoise.`,
    data: { target, noise, riot, classification: report.classification ?? null, name: report.name ?? null },
  });
  emit({ type: "done", summary: noise ? "GreyNoise lookup finished: noise." : "GreyNoise lookup finished: not noise." });
}
