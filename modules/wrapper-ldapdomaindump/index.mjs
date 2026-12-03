import { spawn } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? "");
  const domain = String(request.options?.domain ?? "WORKGROUP");
  const user = String(request.options?.user ?? "");
  const password = String(request.options?.password ?? "");
  const dir = await mkdtemp(join(tmpdir(), "cantarella-ldapdump-"));
  const child = spawn("ldapdomaindump", ["-u", `${domain}\\${user}`, "-p", password, target, "-o", dir], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `ldapdomaindump failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", async (code) => {
    let users = [];
    try {
      const parsed = JSON.parse(await readFile(join(dir, "domain_users.json"), "utf8"));
      if (Array.isArray(parsed)) {
        users = parsed.map((entry) => entry.username ?? entry.name ?? "").filter(Boolean);
      }
    } catch {
      users = [];
    }
    if (code !== 0 && !users.length) {
      emit({ type: "error", message: `ldapdomaindump failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `ldapdomaindump found ${users.length} users on ${target}.`,
      data: { target, domain, user, users: users.slice(0, 100) },
    });
    emit({ type: "done", summary: `ldapdomaindump finished: ${users.length} users.` });
  });
});
