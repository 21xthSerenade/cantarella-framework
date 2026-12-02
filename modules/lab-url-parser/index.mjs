let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const result = parseUrl(String(request.target ?? ""));
    emit({ type: "result", summary: result.summary, data: result.data });
    emit({ type: "done", summary: `URL parsing finished: ${result.data.host}.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

function parseUrl(target) {
  let parsed;
  try {
    parsed = new URL(target.trim());
  } catch {
    throw new Error(`Invalid input: expected a URL such as https://example.com/path, got ${target}.`);
  }
  const query = {};
  for (const [key, value] of parsed.searchParams.entries()) {
    query[key] = value;
  }
  return {
    summary: `${parsed.protocol}//${parsed.host}${parsed.pathname}`,
    data: {
      input: target,
      scheme: parsed.protocol.replace(":", ""),
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : null,
      path: parsed.pathname,
      query,
      fragment: parsed.hash ? parsed.hash.slice(1) : "",
    },
  };
}
