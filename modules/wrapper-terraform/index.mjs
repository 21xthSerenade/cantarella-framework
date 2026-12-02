import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const child = spawn("terraform", ["plan", "-no-color", "-input=false"], { cwd: target, stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Terraform failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    let add = 0;
    let change = 0;
    let destroy = 0;
    let found = false;
    const planMatch = plain.match(/Plan:\s+(\d+) to add, (\d+) to change, (\d+) to destroy/);
    if (planMatch) {
      add = Number(planMatch[1]);
      change = Number(planMatch[2]);
      destroy = Number(planMatch[3]);
      found = true;
    } else if (/No changes\./.test(plain)) {
      found = true;
    }
    if (code !== 0 && !found) {
      emit({ type: "error", message: `Terraform failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `Terraform plan: ${add} to add, ${change} to change, ${destroy} to destroy.`,
      data: { target, add, change, destroy },
    });
    emit({ type: "done", summary: `Terraform plan finished: ${add} to add, ${change} to change, ${destroy} to destroy.` });
  });
});
