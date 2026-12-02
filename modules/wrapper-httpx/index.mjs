import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("httpx", ["-u", target, "-json", "-silent"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `httpx failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const probes = [];
    for (const line of stdout.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const item = JSON.parse(trimmed);
        probes.push({
          url: item.url ?? "",
          host: item.host ?? "",
          scheme: item.scheme ?? "",
          status_code: item.status_code ?? null,
          title: item.title ?? "",
          content_length: item.content_length ?? null,
          technologies: item.technologies ?? [],
        });
      } catch {
        // Non-JSON lines are skipped; raw output is kept as evidence.
      }
    }
    if (code !== 0 && !probes.length) {
      emit({ type: "error", message: `httpx failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: probes.length
        ? `httpx probed ${probes.length} target for ${target}.`
        : `httpx finished for ${target} with no probe result.`,
      data: { target, probes: probes.slice(0, 200) },
    });
    emit({ type: "done", summary: `httpx probe finished: ${probes.length} results.` });
  });
});
