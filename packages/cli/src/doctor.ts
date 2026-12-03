import { spawn } from "node:child_process";
import type { LoadedModule } from "../../core/dist/index.js";

// Silent external tool detection, shared by the doctor command and the
// background auto doctor that runs when the console opens. It only
// counts; it prints nothing and never installs anything.

export interface ToolCheck {
  name: string;
  command: string;
  ready: boolean;
}

function commandExists(command: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(command, ["--version"], { stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("close", () => resolve(true));
  });
}

// Checks a list of external tool commands with a small worker pool so a
// full sweep of the manifest tools finishes quickly without flooding
// the machine with processes.
export async function checkToolCommands(
  tools: { name: string; command: string }[],
  concurrency = 8,
): Promise<ToolCheck[]> {
  const results: ToolCheck[] = new Array(tools.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, tools.length) }, async () => {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= tools.length) return;
      const tool = tools[index];
      results[index] = { ...tool, ready: await commandExists(tool.command) };
    }
  });
  await Promise.all(workers);
  return results;
}

export interface ToolCounts {
  ready: number;
  total: number;
}

// Counts every external tool entry across the wrapper manifests. The
// total comes from the manifests, never from a hardcoded number.
export async function countExternalTools(
  modules: Pick<LoadedModule, "manifest">[],
): Promise<ToolCounts> {
  const tools: { name: string; command: string }[] = [];
  for (const { manifest } of modules) {
    for (const tool of manifest.external_tools ?? []) {
      tools.push({ name: tool.name, command: tool.command });
    }
  }
  const checked = await checkToolCommands(tools);
  return {
    ready: checked.filter((tool) => tool.ready).length,
    total: checked.length,
  };
}
