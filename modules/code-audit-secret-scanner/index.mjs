import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? ".");
  const patterns = [
    ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/g],
    ["GitHub token", /\bgh[pousr]_[A-Za-z0-9_]{30,}\b/g],
    ["npm token", /\bnpm_[A-Za-z0-9]{30,}\b/g],
    ["Private key", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g],
    ["Generic secret assignment", /\b(?:api[_-]?key|secret|token|password)\s*[:=]\s*["'][^"'\s]{12,}["']/gi],
  ];
  const skip = new Set(["node_modules", ".git", "dist", ".cantarella"]);
  const findings = [];

  async function scan(file) {
    let text;
    try {
      text = await readFile(file, "utf8");
    } catch {
      return;
    }
    if (text.includes("\0")) return;
    const lines = text.split("\n");
    for (const [name, pattern] of patterns) {
      pattern.lastIndex = 0;
      for (const match of text.matchAll(pattern)) {
        const line = text.slice(0, match.index).split("\n").length;
        findings.push({ type: name, file, line, preview: lines[line - 1]?.trim().slice(0, 80).replace(/(["'])[^"']{8,}(["'])/g, "$1[redacted]$2") });
      }
    }
  }

  async function walk(entry) {
    const info = await stat(entry);
    if (info.isDirectory()) {
      if (skip.has(path.basename(entry))) return;
      for (const child of await readdir(entry)) await walk(path.join(entry, child));
    } else if (info.size <= 1024 * 1024) {
      await scan(entry);
    }
  }

  try {
    await walk(target);
    if (findings.length) {
      emit({
        type: "finding",
        title: "Likely secrets found in local files",
        severity: "high",
        description: `${findings.length} likely secret patterns found. Values are redacted in the result.`,
      });
    }
    emit({
      type: "result",
      summary: findings.length
        ? `Found ${findings.length} likely secrets under ${target}.`
        : `No likely secrets found under ${target}.`,
      data: { target, findings },
    });
    emit({ type: "done", summary: "Secret scan finished." });
  } catch (error) {
    emit({ type: "error", message: `Secret scan failed: ${error.message}` });
    process.exitCode = 1;
  }
});
