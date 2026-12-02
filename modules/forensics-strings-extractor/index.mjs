import { readFileSync } from "node:fs";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const result = extract(request);
    emit({ type: "result", summary: result.summary, data: result.data });
    emit({ type: "done", summary: `Strings extraction finished: ${result.data.count} strings.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

function extract(request) {
  const target = String(request.target ?? "");
  const min = Number(request.options?.min ?? 4);
  if (!Number.isFinite(min) || min < 1) throw new Error("Invalid input: min must be a positive number.");
  let buffer;
  try {
    buffer = readFileSync(target);
  } catch {
    throw new Error(`Cannot read file: ${target}.`);
  }
  const strings = [];
  let current = "";
  for (const byte of buffer) {
    if (byte >= 32 && byte <= 126) {
      current += String.fromCharCode(byte);
    } else {
      if (current.length >= min) strings.push(current);
      current = "";
    }
  }
  if (current.length >= min) strings.push(current);
  return {
    summary: `Extracted ${strings.length} strings from ${target}.`,
    data: { file: target, min, count: strings.length, strings: strings.slice(0, 200) },
  };
}
