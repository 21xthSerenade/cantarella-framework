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
    emit({ type: "done", summary: `SARIF export finished: ${result.data.results} results.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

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
  const results = [];
  for (const event of events) {
    if (event.type !== "result" && event.type !== "error") continue;
    const message = event.type === "result" ? (event.summary ?? "") : (event.message ?? "");
    results.push({ ruleId: "cantarella/result", level: "note", message: { text: message } });
  }
  const sarif = {
    version: "2.1.0",
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    runs: [
      {
        tool: { driver: { name: "Cantarella", version: "1.16.0", rules: [{ id: "cantarella/result", name: "CantarellaResult", shortDescription: { text: "A Cantarella run result." } }] } },
        results,
      },
    ],
  };
  return {
    summary: `SARIF export built: ${results.length} results from ${target}.`,
    data: { source: target, results: results.length, sarif },
  };
}
