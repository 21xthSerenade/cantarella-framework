let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const parts = String(request.target ?? "").trim().split(".");
  if (parts.length !== 3) {
    emit({ type: "error", message: "Target must be a JWT with three dot-separated parts." });
    process.exitCode = 1;
    return;
  }
  try {
    const decode = (part) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    const header = decode(parts[0]);
    const payload = decode(parts[1]);
    const expiresAt = payload.exp ? new Date(payload.exp * 1000).toISOString() : null;
    const expired = payload.exp ? payload.exp * 1000 < Date.now() : null;
    if (header.alg === "none") {
      emit({ type: "finding", title: "JWT uses alg none", severity: "high", description: "The token header declares no signature algorithm." });
    }
    emit({
      type: "result",
      summary: `JWT alg ${header.alg ?? "unknown"}, expires ${expiresAt ?? "not set"}${expired ? " (expired)" : ""}.`,
      data: { header, payload, expires_at: expiresAt, expired, signature_present: Boolean(parts[2]) },
    });
    emit({ type: "done", summary: "JWT inspection finished." });
  } catch (error) {
    emit({ type: "error", message: `JWT inspection failed: ${error.message}` });
    process.exitCode = 1;
  }
});
