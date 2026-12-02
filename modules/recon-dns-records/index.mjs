import { promises as dns } from "node:dns";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const domain = String(request.target ?? "").replace(/^https?:\/\//, "").split("/")[0];
  const lookups = {
    A: () => dns.resolve4(domain),
    AAAA: () => dns.resolve6(domain),
    MX: () => dns.resolveMx(domain),
    NS: () => dns.resolveNs(domain),
    TXT: () => dns.resolveTxt(domain),
    CNAME: () => dns.resolveCname(domain),
    SOA: () => dns.resolveSoa(domain),
  };
  const records = {};
  for (const [type, lookup] of Object.entries(lookups)) {
    try {
      const values = await lookup();
      if (values && (Array.isArray(values) ? values.length : true)) records[type] = values;
    } catch {
      // No records of this type.
    }
  }
  const count = Object.keys(records).length;
  emit({
    type: "result",
    summary: `Found ${count} DNS record types for ${domain}: ${Object.keys(records).join(", ") || "none"}.`,
    data: { domain, records },
  });
  emit({ type: "done", summary: `DNS lookup finished for ${domain}.` });
});
