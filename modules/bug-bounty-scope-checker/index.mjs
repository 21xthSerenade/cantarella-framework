import { readFile } from "node:fs/promises";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const scopeFile = String(request.options?.scope ?? "scope.txt");
  try {
    const host = new URL(/^https?:\/\//.test(target) ? target : `https://${target}`).hostname.toLowerCase();
    const rules = (await readFile(scopeFile, "utf8"))
      .split("\n")
      .map((line) => line.trim().toLowerCase())
      .filter((line) => line && !line.startsWith("#"));
    const matched = rules.find((rule) => {
      const clean = rule.replace(/^https?:\/\//, "").split("/")[0];
      return clean.startsWith("*.") ? host.endsWith(clean.slice(1)) : host === clean;
    });
    emit({
      type: "result",
      summary: matched ? `${host} is in scope (${matched}).` : `${host} is not in the scope list.`,
      data: { host, scope_file: scopeFile, in_scope: Boolean(matched), matched_rule: matched ?? null, rules: rules.length },
    });
    emit({ type: "done", summary: "Scope check finished." });
  } catch (error) {
    emit({ type: "error", message: `Scope check failed: ${error.message}` });
    process.exitCode = 1;
  }
});
