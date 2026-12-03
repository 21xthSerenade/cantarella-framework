import { readFileSync } from "node:fs";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const result = build(String(request.target ?? ""));
    emit({ type: "result", summary: result.summary, data: result.data });
    emit({ type: "done", summary: `PDF export finished: ${result.data.events} events.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

function escapePdf(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function buildPdf(lines) {
  const contentLines = [];
  let y = 750;
  for (const line of lines.slice(0, 40)) {
    contentLines.push(`BT /F1 11 Tf 40 ${y} Td (${escapePdf(line)}) Tj ET`);
    y -= 16;
  }
  const content = contentLines.join("\n");
  const contentBuffer = Buffer.from(content, "utf8");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${contentBuffer.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  const parts = [Buffer.from("%PDF-1.4\n", "utf8")];
  const offsets = [0];
  let offset = parts[0].length;
  objects.forEach((object, index) => {
    const body = Buffer.from(`${index + 1} 0 obj\n${object}\nendobj\n`, "utf8");
    offsets.push(offset);
    parts.push(body);
    offset += body.length;
  });
  const xrefOffset = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) {
    xref += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  parts.push(Buffer.from(xref, "utf8"));
  return Buffer.concat(parts);
}

function build(target) {
  let raw;
  try {
    raw = readFileSync(target, "utf8");
  } catch {
    throw new Error(`Cannot read results file: ${target}.`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid results file: ${target} is not valid JSON.`);
  }
  const events = Array.isArray(parsed.events) ? parsed.events : [];
  const lines = [`Cantarella Report: ${parsed.module?.id ?? "unknown"}`];
  let count = 0;
  for (const event of events) {
    if (event.type !== "result" && event.type !== "error") continue;
    const text = event.type === "result" ? (event.summary ?? "") : (event.message ?? "");
    lines.push(`[${event.type}] ${text}`);
    count += 1;
  }
  const pdf = buildPdf(lines);
  return {
    summary: `PDF export built: ${count} events from ${target}.`,
    data: { source: target, events: count, pdf: pdf.toString("base64") },
  };
}
