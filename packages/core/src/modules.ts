import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { validateManifest, type ModuleManifest } from "../../module-sdk/dist/index.js";

export interface LoadedModule {
  manifest: ModuleManifest;
  directory: string;
}

export async function discoverModules(root: string): Promise<LoadedModule[]> {
  const modulesDir = path.join(root, "modules");
  let entries: string[] = [];
  try {
    entries = await readdir(modulesDir);
  } catch {
    return [];
  }
  const modules: LoadedModule[] = [];
  for (const entry of entries.sort()) {
    const directory = path.join(modulesDir, entry);
    try {
      const raw = await readFile(path.join(directory, "module.json"), "utf8");
      modules.push({ manifest: validateManifest(JSON.parse(raw)), directory });
    } catch {
      // Invalid or incomplete module folders are skipped during discovery.
      // `canta doctor` will report them in a later phase.
    }
  }
  return modules;
}

export function findModule(modules: LoadedModule[], id: string): LoadedModule | undefined {
  return modules.find((module) => module.manifest.id === id);
}
