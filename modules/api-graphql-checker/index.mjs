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
  const url = `${base}/graphql`;
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "{ __schema { types { name } } }" }),
    });
  } catch (error) {
    throw new Error(`GraphQL check failed: cannot reach ${url}: ${error.message}`);
  }
  if (!response.ok) {
    throw new Error(`GraphQL check failed: HTTP ${response.status} for ${url}.`);
  }
  let report;
  try {
    report = await response.json();
  } catch {
    throw new Error(`GraphQL check failed: ${url} did not return JSON.`);
  }
  const types = report.data?.__schema?.types;
  const enabled = Array.isArray(types);
  const typeNames = enabled ? types.map((type) => type.name).filter(Boolean) : [];
  emit({
    type: "result",
    summary: enabled ? `GraphQL introspection is enabled on ${target}: ${typeNames.length} types.` : `GraphQL introspection is disabled on ${target}.`,
    data: { target, introspection: enabled, types: typeNames.length, type_names: typeNames.slice(0, 50) },
  });
  emit({ type: "done", summary: enabled ? `GraphQL check finished: introspection enabled, ${typeNames.length} types.` : "GraphQL check finished: introspection disabled." });
}
