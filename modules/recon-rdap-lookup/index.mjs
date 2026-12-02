let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const domain = String(request.target ?? "").replace(/^https?:\/\//, "").split("/")[0].toLowerCase();
  try {
    const response = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`RDAP returned HTTP ${response.status}`);
    const body = await response.json();
    const events = Object.fromEntries((body.events ?? []).map((event) => [event.eventAction, event.eventDate]));
    emit({
      type: "result",
      summary: `${domain}: registered ${events.registration ?? "unknown"}, expires ${events.expiration ?? "unknown"}.`,
      data: {
        domain,
        handle: body.handle,
        status: body.status,
        nameservers: body.nameservers?.map((item) => item.ldhName),
        events,
      },
    });
    emit({ type: "done", summary: "RDAP lookup finished." });
  } catch (error) {
    emit({ type: "error", message: `RDAP lookup failed: ${error.message}` });
    process.exitCode = 1;
  }
});
