import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  try {
    const [data, info] = await Promise.all([readFile(target), stat(target)]);
    const hash = (algorithm) => createHash(algorithm).update(data).digest("hex");
    const hashes = { md5: hash("md5"), sha1: hash("sha1"), sha256: hash("sha256") };
    emit({
      type: "result",
      summary: `${target}: ${info.size} bytes, SHA-256 ${hashes.sha256}.`,
      data: { file: target, size_bytes: info.size, modified_at: info.mtime.toISOString(), hashes },
    });
    emit({ type: "done", summary: "File hash finished." });
  } catch (error) {
    emit({ type: "error", message: `File hash failed: ${error.message}` });
    process.exitCode = 1;
  }
});
