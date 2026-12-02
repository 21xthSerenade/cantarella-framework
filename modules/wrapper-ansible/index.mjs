import { spawn } from "node:child_process";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const args = [target];
  const inventory = String(request.options?.inventory ?? "").trim();
  if (inventory) args.push("-i", inventory);
  const tags = String(request.options?.tags ?? "").trim();
  if (tags) args.push("--tags", tags);
  const child = spawn("ansible-playbook", args, { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `Ansible failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", (code) => {
    const plain = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const hosts = [];
    for (const line of plain.split("\n")) {
      const trimmed = line.trim();
      const match = trimmed.match(/^(\S+)\s+:\s+ok=(\d+)\s+changed=(\d+)\s+unreachable=(\d+)\s+failed=(\d+)\s+skipped=(\d+)/);
      if (!match) continue;
      hosts.push({
        host: match[1],
        ok: Number(match[2]),
        changed: Number(match[3]),
        unreachable: Number(match[4]),
        failed: Number(match[5]),
        skipped: Number(match[6]),
      });
    }
    if (code !== 0 && !hosts.length) {
      emit({ type: "error", message: `Ansible failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    const failed = hosts.reduce((sum, host) => sum + host.failed, 0);
    const changed = hosts.reduce((sum, host) => sum + host.changed, 0);
    emit({
      type: "result",
      summary: `Ansible playbook finished: ${failed} failed, ${changed} changed across ${hosts.length} hosts.`,
      data: { target, hosts, total_failed: failed, total_changed: changed },
    });
    emit({ type: "done", summary: `Ansible playbook finished: ${failed} failed, ${changed} changed.` });
  });
});
