import net from "node:net";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const raw = String(request.target ?? "").replace(/^https?:\/\//, "").split("/")[0];
  const [host, portText] = raw.split(":");
  const port = Number(portText ?? 80);
  let banner = "";
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    const clean = banner.replace(/[^\x20-\x7e\r\n\t]/g, ".").trim().slice(0, 500);
    emit({
      type: "result",
      summary: clean ? `${host}:${port} banner: ${clean.split("\n")[0]}` : `${host}:${port} sent no banner.`,
      data: { host, port, banner: clean },
    });
    emit({ type: "done", summary: "Service banner check finished." });
    socket.destroy();
  };
  const socket = net.connect({ host, port, timeout: 5000 }, () => {
    if (request.options?.send) socket.write(`${request.options.send}\r\n`);
    setTimeout(finish, 800);
  });
  socket.on("data", (chunk) => (banner += chunk.toString("utf8")));
  socket.on("timeout", () => {
    emit({ type: "error", message: `Connection to ${host}:${port} timed out.` });
    process.exitCode = 1;
    socket.destroy();
  });
  socket.on("error", (error) => {
    if (finished) return;
    emit({ type: "error", message: `Service banner failed: ${error.message}` });
    process.exitCode = 1;
  });
});
