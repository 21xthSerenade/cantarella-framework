import { access, readFile } from "node:fs/promises";
import path from "node:path";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = String(request.target ?? ".");
  const file = target.endsWith("package.json") ? target : path.join(target, "package.json");
  try {
    const pkg = JSON.parse(await readFile(file, "utf8"));
    const dependencies = Object.keys(pkg.dependencies ?? {});
    const devDependencies = Object.keys(pkg.devDependencies ?? {});
    const scripts = Object.keys(pkg.scripts ?? {});
    let lockfile = null;
    for (const name of ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb"]) {
      try {
        await access(path.join(path.dirname(file), name));
        lockfile = name;
        break;
      } catch {}
    }
    const riskyScripts = scripts.filter((name) => /^(preinstall|install|postinstall|prepare)$/.test(name));
    if (!lockfile) {
      emit({ type: "finding", title: "No JavaScript lockfile found", severity: "low", description: "Dependency versions may drift between installs." });
    }
    emit({
      type: "result",
      summary: `${pkg.name ?? file}: ${dependencies.length} dependencies, ${devDependencies.length} dev dependencies, lockfile ${lockfile ?? "missing"}.`,
      data: { file, name: pkg.name, version: pkg.version, dependencies, dev_dependencies: devDependencies, scripts, risky_scripts: riskyScripts, lockfile },
    });
    emit({ type: "done", summary: "Package audit finished." });
  } catch (error) {
    emit({ type: "error", message: `Package audit failed: ${error.message}` });
    process.exitCode = 1;
  }
});
