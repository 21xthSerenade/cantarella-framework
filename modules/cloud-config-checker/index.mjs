import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? path.join(os.homedir(), ".aws", "config"));
  try {
    const text = await readFile(target, "utf8");
    const profiles = [];
    let current = null;
    for (const rawLine of text.split("\n")) {
      const line = rawLine.trim();
      const section = line.match(/^\[(?:profile\s+)?([^\]]+)\]$/);
      if (section) {
        current = { profile: section[1], region: null, output: null };
        profiles.push(current);
        continue;
      }
      if (!current) continue;
      const region = line.match(/^region\s*=\s*(\S+)/);
      const output = line.match(/^output\s*=\s*(\S+)/);
      if (region) current.region = region[1];
      if (output) current.output = output[1];
    }
    emit({
      type: "result",
      summary: `Found ${profiles.length} cloud config profiles in ${target}.`,
      data: { file: target, profiles },
    });
    emit({ type: "done", summary: "Cloud config check finished." });
  } catch (error) {
    emit({ type: "error", message: `Cloud config check failed: ${error.message}` });
    process.exitCode = 1;
  }
});
