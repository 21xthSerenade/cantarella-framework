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
  const dir = await mkdtemp(join(tmpdir(), "cantarella-bulkextractor-"));
  const child = spawn("bulk_extractor", ["-o", dir, target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `bulk_extractor failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", async (code) => {
    const emails = [];
    const urls = [];
    try {
      const emailRaw = await readFile(join(dir, "email.txt"), "utf8");
      for (const line of emailRaw.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const match = trimmed.match(/(\S+@\S+)/);
        if (match) emails.push(match[1]);
      }
    } catch {
      // no email.txt, fine
    }
    try {
      const urlRaw = await readFile(join(dir, "url.txt"), "utf8");
      for (const line of urlRaw.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const match = trimmed.match(/(https?:\/\/\S+)/);
        if (match) urls.push(match[1]);
      }
    } catch {
      // no url.txt, fine
    }
    if (code !== 0 && !emails.length && !urls.length) {
      emit({ type: "error", message: `bulk_extractor failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `bulk_extractor found ${emails.length} emails and ${urls.length} URLs in ${target}.`,
      data: { target, emails: emails.slice(0, 100), urls: urls.slice(0, 100) },
    });
    emit({ type: "done", summary: `bulk_extractor finished: ${emails.length} emails, ${urls.length} URLs.` });
  });
});
