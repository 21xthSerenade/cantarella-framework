let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = /^https?:\/\//.test(request.target) ? request.target : `https://${request.target}`;
  try {
    const response = await fetch(target, {
      method: "OPTIONS",
      headers: {
        Origin: "https://example.com",
        "Access-Control-Request-Method": "GET",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    const allowOrigin = response.headers.get("access-control-allow-origin");
    const allowCredentials = response.headers.get("access-control-allow-credentials");
    if (allowOrigin === "*" && allowCredentials === "true") {
      emit({
        type: "finding",
        title: "Wildcard CORS with credentials",
        severity: "medium",
        description: "The response allows any origin while also allowing credentials.",
      });
    }
    emit({
      type: "result",
      summary: `${target} CORS allow-origin: ${allowOrigin ?? "not set"}.`,
      data: {
        url: target,
        status: response.status,
        allow_origin: allowOrigin,
        allow_credentials: allowCredentials,
        allow_methods: response.headers.get("access-control-allow-methods"),
        allow_headers: response.headers.get("access-control-allow-headers"),
      },
    });
    emit({ type: "done", summary: "CORS check finished." });
  } catch (error) {
    emit({ type: "error", message: `CORS check failed: ${error.message}` });
    process.exitCode = 1;
  }
});
