import http from "node:http";
import https from "node:https";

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

function check(target, emit) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = new URL(target);
    } catch {
      reject(new Error(`WebSocket check failed: invalid URL ${target}.`));
      return;
    }
    const lib = url.protocol === "https:" || url.protocol === "wss:" ? https : http;
    const request = lib.request(url, {
      method: "GET",
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
        "Sec-WebSocket-Version": "13",
      },
    });
    const timer = setTimeout(() => {
      request.destroy(new Error("timeout"));
    }, 5000);
    request.on("upgrade", (response) => {
      clearTimeout(timer);
      emit({
        type: "result",
        summary: `${target} accepts WebSocket upgrades.`,
        data: { target, websocket: true, status: response.statusCode },
      });
      emit({ type: "done", summary: "WebSocket check finished: upgrade accepted." });
      resolve();
    });
    request.on("response", (response) => {
      clearTimeout(timer);
      emit({
        type: "result",
        summary: `${target} does not accept WebSocket upgrades (HTTP ${response.statusCode}).`,
        data: { target, websocket: false, status: response.statusCode },
      });
      emit({ type: "done", summary: "WebSocket check finished: no upgrade." });
      response.resume();
      resolve();
    });
    request.on("error", (error) => {
      clearTimeout(timer);
      reject(new Error(`WebSocket check failed: cannot reach ${target}: ${error.message}`));
    });
    request.end();
  });
}
