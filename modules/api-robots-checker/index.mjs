let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  check(String(request.target ?? ""), emit).catch((error) => {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  });
});

async function check(target, emit) {
  const base = target.replace(/\/$/, "");
  const url = `${base}/robots.txt`;
  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new Error(`Robots check failed: cannot fetch ${url}: ${error.message}`);
  }
  if (response.status === 404) {
    emit({
      type: "result",
      summary: `No robots.txt found on ${target}.`,
      data: { target, exists: false, disallow: [], allow: [], sitemaps: [] },
    });
    emit({ type: "done", summary: "Robots check finished: no robots.txt." });
    return;
  }
  if (!response.ok) {
    throw new Error(`Robots check failed: HTTP ${response.status} for ${url}.`);
  }
  const text = await response.text();
  const disallow = [];
  const allow = [];
  const sitemaps = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^(\S+):\s*(.*)$/);
    if (!match) continue;
    const directive = match[1].toLowerCase();
    const value = match[2].trim();
    if (directive === "disallow" && value) disallow.push(value);
    else if (directive === "allow" && value) allow.push(value);
    else if (directive === "sitemap" && value) sitemaps.push(value);
  }
  emit({
    type: "result",
    summary: `robots.txt for ${target}: ${disallow.length} disallowed paths.`,
    data: { target, exists: true, disallow, allow, sitemaps },
  });
  emit({ type: "done", summary: `Robots check finished: ${disallow.length} disallowed paths.` });
}
