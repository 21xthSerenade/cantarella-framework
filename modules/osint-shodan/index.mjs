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
  const apiKey = process.env.CANTA_SHODAN_API_KEY ?? "";
  if (!apiKey) {
    throw new Error("Shodan lookup needs an API key: set CANTA_SHODAN_API_KEY.");
  }
  const base = (process.env.CANTA_SHODAN_API_URL ?? "https://api.shodan.io").replace(/\/$/, "");
  const url = `${base}/shodan/host/${encodeURIComponent(target)}?key=${encodeURIComponent(apiKey)}`;
  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new Error(`Shodan lookup failed: cannot reach ${base}: ${error.message}`);
  }
  if (!response.ok) {
    throw new Error(`Shodan lookup failed: HTTP ${response.status} for ${target}.`);
  }
  const report = await response.json();
  const ports = Array.isArray(report.ports) ? report.ports : [];
  const services = [];
  if (Array.isArray(report.data)) {
    for (const entry of report.data) {
      services.push({ port: entry.port ?? null, product: entry.product ?? "", transport: entry.transport ?? "" });
    }
  }
  emit({
    type: "result",
    summary: `Shodan found ${ports.length} open ports on ${target}.`,
    data: { target, ip: report.ip_str ?? target, org: report.org ?? "", os: report.os ?? "", ports, services: services.slice(0, 100) },
  });
  emit({ type: "done", summary: `Shodan lookup finished: ${ports.length} open ports.` });
}
