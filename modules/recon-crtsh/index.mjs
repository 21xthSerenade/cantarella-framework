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
  const base = (process.env.CANTA_CRTSH_API_URL ?? "https://crt.sh").replace(/\/$/, "");
  const url = `${base}/?q=${encodeURIComponent(target)}&output=json`;
  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new Error(`crt.sh lookup failed: cannot reach ${base}: ${error.message}`);
  }
  if (!response.ok) {
    throw new Error(`crt.sh lookup failed: HTTP ${response.status} for ${target}.`);
  }
  let entries;
  try {
    entries = await response.json();
  } catch {
    throw new Error(`crt.sh lookup failed: ${base} did not return JSON.`);
  }
  if (!Array.isArray(entries)) {
    throw new Error(`crt.sh lookup failed: unexpected response for ${target}.`);
  }
  const subdomains = new Set();
  for (const entry of entries) {
    const value = String(entry.name_value ?? "");
    for (const name of value.split("\n")) {
      const clean = name.trim().replace(/^\*\./, "");
      if (clean) subdomains.add(clean);
    }
  }
  emit({
    type: "result",
    summary: `crt.sh found ${entries.length} certificates and ${subdomains.size} subdomains for ${target}.`,
    data: { target, certificates: entries.length, subdomains: [...subdomains].sort().slice(0, 200) },
  });
  emit({ type: "done", summary: `crt.sh lookup finished: ${subdomains.size} subdomains.` });
}
