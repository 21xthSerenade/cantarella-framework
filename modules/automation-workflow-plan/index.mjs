import { readFile } from "node:fs/promises";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const plan = JSON.parse(await readFile(request.target, "utf8"));
    const steps = Array.isArray(plan) ? plan : plan.steps;
    if (!Array.isArray(steps)) throw new Error("Workflow plan must be an array or an object with a steps array.");
    const normalized = steps.map((step, index) => {
      if (!step?.module) throw new Error(`Step ${index + 1} is missing a module.`);
      return { step: index + 1, module: step.module, target: step.target ?? null, options: step.options ?? {} };
    });
    emit({
      type: "result",
      summary: `Workflow plan is valid with ${normalized.length} steps.`,
      data: { name: plan.name ?? null, steps: normalized },
    });
    emit({ type: "done", summary: "Workflow plan validation finished." });
  } catch (error) {
    emit({ type: "error", message: `Workflow plan failed: ${error.message}` });
    process.exitCode = 1;
  }
});
