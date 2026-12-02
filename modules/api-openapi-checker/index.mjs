import { readFile } from "node:fs/promises";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  try {
    const text = /^https?:\/\//.test(target)
      ? await (await fetch(target, { signal: AbortSignal.timeout(8000) })).text()
      : await readFile(target, "utf8");
    const doc = JSON.parse(text);
    const paths = doc.paths ?? {};
    const methods = {};
    const operations = [];
    for (const [route, item] of Object.entries(paths)) {
      for (const method of Object.keys(item ?? {})) {
        if (!["get", "post", "put", "patch", "delete", "head", "options"].includes(method)) continue;
        methods[method.toUpperCase()] = (methods[method.toUpperCase()] ?? 0) + 1;
        operations.push({ method: method.toUpperCase(), path: route, secured: Boolean(item[method]?.security?.length || doc.security?.length) });
      }
    }
    const schemes = Object.keys(doc.components?.securitySchemes ?? doc.securityDefinitions ?? {});
    const unsecured = operations.filter((operation) => !operation.secured);
    emit({
      type: "result",
      summary: `OpenAPI ${doc.openapi ?? doc.swagger ?? "unknown"}: ${Object.keys(paths).length} paths, ${operations.length} operations, ${schemes.length} security schemes.`,
      data: {
        title: doc.info?.title,
        version: doc.info?.version,
        paths: Object.keys(paths).length,
        methods,
        security_schemes: schemes,
        operations_without_security: unsecured,
      },
    });
    emit({ type: "done", summary: "OpenAPI check finished." });
  } catch (error) {
    emit({ type: "error", message: `OpenAPI check failed: ${error.message}` });
    process.exitCode = 1;
  }
});
