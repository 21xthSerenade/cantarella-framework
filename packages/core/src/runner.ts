import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ModuleEvent, ModuleRunRequest } from "../../module-sdk/dist/index.js";
import type { LoadedModule } from "./modules.js";
import { indexRun, workspaceDir } from "./store.js";

export interface RunOutcome {
  runId: string;
  status: "completed" | "failed";
  summary: string;
  resultsPath: string;
  rawOutputPath: string;
  events: ModuleEvent[];
}

function makeRunId(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `${stamp}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function runModule(
  root: string,
  loaded: LoadedModule,
  target: string,
  options: Record<string, string | number | boolean> = {},
  onEvent: (event: ModuleEvent) => void = () => {},
): Promise<RunOutcome> {
  const runId = makeRunId();
  const startedAt = new Date().toISOString();
  const workspace = workspaceDir(root);
  const runDir = path.join(workspace, "runs", runId);
  await mkdir(runDir, { recursive: true });

  const request: ModuleRunRequest = {
    schema_version: 1,
    run_id: runId,
    module_id: loaded.manifest.id,
    target,
    options,
    workspace,
  };

  const entryPath = path.join(loaded.directory, loaded.manifest.entry);
  const command = entryPath.endsWith(".py")
    ? { file: "python3", args: [entryPath] }
    : entryPath.endsWith(".go")
      ? { file: "go", args: ["run", entryPath] }
      : { file: process.execPath, args: [entryPath] };
  const child = spawn(command.file, command.args, {
    cwd: loaded.directory,
    stdio: ["pipe", "pipe", "pipe"],
  });

  let raw = "";
  let stderr = "";
  const events: ModuleEvent[] = [];
  let buffer = "";

  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    raw += chunk;
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const event = JSON.parse(line) as ModuleEvent;
        const stamped: ModuleEvent = { ...event, at: new Date().toISOString() };
        events.push(stamped);
        onEvent(stamped);
      } catch {
        // Non-JSON stdout is kept in the raw evidence file only.
      }
    }
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => {
    stderr += chunk;
  });

  child.stdin.end(`${JSON.stringify(request)}\n`);
  const exitCode = await new Promise<number | null>((resolve) => {
    child.on("close", resolve);
  });

  const done = events.find((event) => event.type === "done");
  const error = events.find((event) => event.type === "error");
  const status = exitCode === 0 && !error ? "completed" : "failed";
  const summary =
    done?.type === "done"
      ? done.summary
      : error?.type === "error"
        ? error.message
        : status === "completed"
          ? "Run completed."
          : `Module exited with code ${String(exitCode)}.`;

  const results = {
    schema_version: 1,
    run_id: runId,
    module: {
      id: loaded.manifest.id,
      name: loaded.manifest.name,
      version: loaded.manifest.version,
      category: loaded.manifest.category,
      risk: loaded.manifest.risk,
    },
    target,
    status,
    summary,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    events,
  };

  const resultsPath = path.join(runDir, "results.json");
  const rawOutputPath = path.join(runDir, "raw-output.txt");
  await writeFile(resultsPath, `${JSON.stringify(results, null, 2)}\n`, "utf8");
  await writeFile(rawOutputPath, stderr ? `${raw}\n[stderr]\n${stderr}` : raw, "utf8");
  await indexRun(root, {
    run_id: runId,
    module_id: loaded.manifest.id,
    module_name: loaded.manifest.name,
    target,
    status,
    summary,
    finished_at: results.finished_at,
    results_path: resultsPath,
  });

  return { runId, status, summary, resultsPath, rawOutputPath, events };
}
