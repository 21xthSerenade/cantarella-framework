import tls from "node:tls";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const raw = String(request.target ?? "").replace(/^https?:\/\//, "").split("/")[0];
  const [host, portText] = raw.split(":");
  const port = Number(portText ?? 443);
  if (!host) {
    emit({ type: "error", message: "A target host is required." });
    process.exitCode = 1;
    return;
  }
  const socket = tls.connect({ host, port, servername: host, timeout: 8000 }, () => {
    const cert = socket.getPeerCertificate();
    const validTo = cert.valid_to ? new Date(cert.valid_to) : null;
    const daysLeft = validTo ? Math.floor((validTo.getTime() - Date.now()) / 86400000) : null;
    if (daysLeft !== null && daysLeft < 30) {
      emit({
        type: "finding",
        title: daysLeft < 0 ? "TLS certificate expired" : "TLS certificate expires soon",
        severity: daysLeft < 0 ? "high" : "medium",
        description: `Certificate for ${host} expires in ${daysLeft} days.`,
      });
    }
    emit({
      type: "result",
      summary: `${host}:${port} uses ${socket.getProtocol()}; certificate expires ${cert.valid_to ?? "unknown"} (${daysLeft ?? "?"} days).`,
      data: {
        host,
        port,
        protocol: socket.getProtocol(),
        authorized: socket.authorized,
        subject: cert.subject,
        issuer: cert.issuer,
        valid_from: cert.valid_from,
        valid_to: cert.valid_to,
        days_left: daysLeft,
        fingerprint256: cert.fingerprint256,
      },
    });
    emit({ type: "done", summary: `TLS check finished for ${host}.` });
    socket.end();
  });
  socket.on("timeout", () => {
    emit({ type: "error", message: `TLS connection to ${host}:${port} timed out.` });
    process.exitCode = 1;
    socket.destroy();
  });
  socket.on("error", (error) => {
    emit({ type: "error", message: `TLS check failed for ${host}:${port}: ${error.message}` });
    process.exitCode = 1;
  });
});
