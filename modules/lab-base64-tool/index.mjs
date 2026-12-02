let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const result = convert(request);
    emit({ type: "result", summary: result.summary, data: result.data });
    emit({ type: "done", summary: `Conversion finished: ${result.data.operation} ${result.data.format}.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

function convert(request) {
  const text = String(request.target ?? "");
  const operation = String(request.options?.operation ?? "encode");
  const format = String(request.options?.format ?? "base64");
  if (operation !== "encode" && operation !== "decode") throw new Error(`Invalid input: operation must be encode or decode, got ${operation}.`);
  if (!["base64", "hex", "url"].includes(format)) throw new Error(`Invalid input: format must be base64, hex, or url, got ${format}.`);
  let output;
  try {
    if (format === "base64") {
      output = operation === "encode" ? Buffer.from(text, "utf8").toString("base64") : Buffer.from(text, "base64").toString("utf8");
    } else if (format === "hex") {
      output = operation === "encode" ? Buffer.from(text, "utf8").toString("hex") : Buffer.from(text, "hex").toString("utf8");
    } else {
      output = operation === "encode" ? encodeURIComponent(text) : decodeURIComponent(text);
    }
  } catch {
    throw new Error(`Invalid input: cannot ${operation} as ${format}: ${text}.`);
  }
  const shown = output.length > 80 ? `${output.slice(0, 80)}...` : output;
  return {
    summary: `${operation} ${format}: ${shown}`,
    data: { input: text, operation, format, output },
  };
}
