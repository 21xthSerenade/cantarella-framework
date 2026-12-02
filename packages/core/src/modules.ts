import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { validateManifest, type ModuleManifest } from "../../module-sdk/dist/index.js";

export interface LoadedModule {
  manifest: ModuleManifest;
  directory: string;
}

export async function discoverModules(root: string): Promise<LoadedModule[]> {
  const { workspaceDir } = await import("./store.js");
  const searchDirs = [path.join(root, "modules"), path.join(workspaceDir(root), "modules")];
  const modules: LoadedModule[] = [];
  const seen = new Set<string>();
  for (const modulesDir of searchDirs) {
    let entries: string[] = [];
    try {
      entries = await readdir(modulesDir);
    } catch {
      continue;
    }
    for (const entry of entries.sort()) {
      const directory = path.join(modulesDir, entry);
    try {
      const raw = await readFile(path.join(directory, "module.json"), "utf8");
      const manifest = validateManifest(JSON.parse(raw));
      if (seen.has(manifest.id)) continue;
      seen.add(manifest.id);
      modules.push({ manifest, directory });
      } catch {
        // Invalid or incomplete module folders are skipped during discovery.
      }
    }
  }
  return modules;
}

export function findModule(modules: LoadedModule[], id: string): LoadedModule | undefined {
  return modules.find((module) => module.manifest.id === id);
}
