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
  const profile = String(request.options?.profile ?? "xccdf_org.ssgproject.content_profile_standard");
  const dir = await mkdtemp(join(tmpdir(), "cantarella-openscap-"));
  const report = join(dir, "results.xml");
  const child = spawn("oscap", ["xccdf", "eval", "--profile", profile, "--results", report, target], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.on("error", (error) => {
    emit({ type: "error", message: `OpenSCAP failed: ${error.message}` });
    process.exitCode = 1;
  });
  child.on("close", async (code) => {
    let pass = 0;
    let fail = 0;
    try {
      const xml = await readFile(report, "utf8");
      pass = (xml.match(/result="pass"/g) ?? []).length;
      fail = (xml.match(/result="fail"/g) ?? []).length;
    } catch {
      // no results file, keep zero
    }
    if (code !== 0 && code !== 2 && !pass && !fail) {
      emit({ type: "error", message: `OpenSCAP failed: ${stderr.trim() || `exited with ${code}`}` });
      process.exitCode = 1;
      return;
    }
    emit({
      type: "result",
      summary: `OpenSCAP evaluated ${target}: ${pass} passed, ${fail} failed.`,
      data: { target, profile, pass, fail },
    });
    emit({ type: "done", summary: `OpenSCAP finished: ${pass} passed, ${fail} failed.` });
  });
});
