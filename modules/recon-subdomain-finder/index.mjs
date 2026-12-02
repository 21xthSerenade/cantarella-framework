import { promises as dns } from "node:dns";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const domain = String(request.target ?? "").replace(/^https?:\/\//, "").split("/")[0];
  if (!domain) {
    emit({ type: "error", message: "A target domain is required." });
    process.exitCode = 1;
    return;
  }
  const labels = String(request.options?.wordlist ?? "www,api,app,admin,mail,dev,staging")
    .split(",")
    .map((label) => label.trim())
    .filter(Boolean);
  emit({ type: "progress", message: `Checking ${labels.length} labels under ${domain}.`, percent: 10 });
  const found = [];
  await Promise.all(
    labels.map(async (label) => {
      const host = `${label}.${domain}`;
      const records = {};
      for (const [type, lookup] of [
        ["A", () => dns.resolve4(host)],
        ["AAAA", () => dns.resolve6(host)],
        ["CNAME", () => dns.resolveCname(host)],
      ]) {
        try {
          const values = await lookup();
          if (values.length) records[type] = values;
        } catch {
          // No record of this type.
        }
      }
      if (Object.keys(records).length) found.push({ host, records });
    }),
  );
  found.sort((a, b) => a.host.localeCompare(b.host));
  emit({
    type: "result",
    summary: found.length
      ? `Found ${found.length} subdomains of ${domain}: ${found.map((item) => item.host).join(", ")}.`
      : `No subdomains found for ${domain} with the current wordlist.`,
    data: { domain, subdomains: found },
  });
  emit({ type: "done", summary: `Subdomain search finished for ${domain}: ${found.length} found.` });
});
