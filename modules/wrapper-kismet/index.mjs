import { spawn } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const dir = await mkdtemp(join(tmpdir(), "cantarella-kismet-"));
  const report = join(dir, "devices.json");
  const child = spawn("kismetdb", ["--in", target, "--out", report, "--devices"], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `kismetdb failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", async (code) => {
    let devices = [];
    try {
      const parsed = JSON.parse(await readFile(report, "utf8"));
      if (Array.isArray(parsed)) devices = parsed;
      else if (Array.isArray(parsed.devices)) devices = parsed.devices;
    } catch {
      devices = [];
    }
    if (code !== 0 && !devices.length) {
      emit({ type: "error", message: `kismetdb failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Kismet found ${devices.length} devices in ${target}.`,
      data: { target, devices: devices.slice(0, 100) },
    });
    emit({ type: "done", summary: `Kismet finished: ${devices.length} devices.` });
  });
});
