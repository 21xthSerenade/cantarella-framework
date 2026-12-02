const KEV_FEED_URL = process.env.CANTA_KEV_FEED_URL ?? "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";
const EPSS_API_URL = process.env.CANTA_EPSS_API_URL ?? "https://api.first.org/data/v1/epss";

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return response.json();
}

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const cve = String(request.target ?? "").trim().toUpperCase();
  if (!/^CVE-\d{4}-\d{4,}$/.test(cve)) {
    emit({ type: "error", message: `Invalid CVE ID: ${String(request.target ?? "")}. Expected a format like CVE-2021-44228.` });
    process.exitCode = 1;
    return;
  }
  try {
    const [kevResult, epssResult] = await Promise.allSettled([
      fetchJson(KEV_FEED_URL),
      fetchJson(`${EPSS_API_URL}?cve=${encodeURIComponent(cve)}`),
    ]);
    if (kevResult.status === "rejected" && epssResult.status === "rejected") {
      emit({ type: "error", message: `Could not reach the KEV feed or the EPSS API: ${kevResult.reason.message}` });
      process.exitCode = 1;
      return;
    }
    let kevEntry = null;
    let kevAvailable = false;
    if (kevResult.status === "fulfilled") {
      kevAvailable = true;
      const vulnerabilities = Array.isArray(kevResult.value?.vulnerabilities) ? kevResult.value.vulnerabilities : [];
      kevEntry = vulnerabilities.find((item) => String(item.cveID ?? "").toUpperCase() === cve) ?? null;
    }
    let epss = null;
    let epssPercentile = null;
    let epssDate = null;
    let epssAvailable = false;
    if (epssResult.status === "fulfilled") {
      epssAvailable = true;
      const row = Array.isArray(epssResult.value?.data) ? epssResult.value.data[0] : null;
      if (row) {
        epss = Number(row.epss);
        epssPercentile = Number(row.percentile);
        epssDate = row.date ?? null;
      }
    }
    const inKev = kevEntry !== null;
    const summary = inKev
      ? `${cve} is in the CISA KEV catalog (due ${kevEntry.dueDate ?? "unknown"})${epss !== null ? ` with EPSS ${epss}.` : "."}`
      : `${cve} is not in the CISA KEV catalog${epss !== null ? `; EPSS ${epss}.` : "."}`;
    emit({
      type: "result",
      summary,
      data: {
        cve,
        in_kev: inKev,
        vendor: kevEntry?.vendorProject ?? null,
        product: kevEntry?.product ?? null,
        date_added: kevEntry?.dateAdded ?? null,
        due_date: kevEntry?.dueDate ?? null,
        kev_available: kevAvailable,
        epss,
        epss_percentile: epssPercentile,
        epss_date: epssDate,
        epss_available: epssAvailable,
      },
    });
    emit({ type: "done", summary: `KEV lookup finished: ${cve} ${inKev ? "is in the CISA KEV catalog" : "is not in the CISA KEV catalog"}.` });
  } catch (error) {
    emit({ type: "error", message: `KEV lookup failed: ${error.message}` });
    process.exitCode = 1;
  }
});
