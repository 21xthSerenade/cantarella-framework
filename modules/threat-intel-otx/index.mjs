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
  const apiKey = process.env.CANTA_OTX_API_KEY ?? "";
  if (!apiKey) {
    throw new Error("OTX lookup needs an API key: set CANTA_OTX_API_KEY.");
  }
  const base = (process.env.CANTA_OTX_API_URL ?? "https://otx.alienvault.com/api/v1").replace(/\/$/, "");
  const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(target);
  const kind = isIp ? "IPv4" : "domain";
  const url = `${base}/indicators/${kind}/${encodeURIComponent(target)}/general`;
  const response = await fetch(url, { headers: { "X-OTX-API-KEY": apiKey } });
  if (!response.ok) {
    throw new Error(`OTX lookup failed: HTTP ${response.status} for ${target}.`);
  }
  const report = await response.json();
  const pulses = Array.isArray(report.pulse_info?.pulses) ? report.pulse_info.pulses : [];
  const count = Number(report.pulse_info?.count ?? pulses.length);
  emit({
    type: "result",
    summary: count ? `${target} appears in ${count} OTX pulses.` : `${target} appears in no OTX pulses.`,
    data: { target, type: kind, pulses: count, pulse_names: pulses.slice(0, 20).map((pulse) => pulse.name ?? "") },
  });
  emit({ type: "done", summary: `OTX lookup finished: ${count} pulses.` });
}
