import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { checkForUpdate, workspaceDir, type LoadedModule } from "../../core/dist/index.js";

// Cache for the main menu banner and info block. The menu reads this file
// at startup instead of doing network calls or repeated tool detection,
// so opening the console stays fast. The file is tiny JSON in the
// workspace directory, for example .cantarella/ui-cache.json.

export type UpdateStatusValue = "up-to-date" | "need-updates" | "unknown";

export interface UiCache {
  version: string;
  fingerprint: string;
  modules: { total: number; wrappers: number; native: number };
  tools: { ready: number; total: number } | null;
  tools_checked_at: string | null;
  update: { status: UpdateStatusValue; checked_at: string | null };
  updated_at: string;
}

// The background update check only runs when the last check is older
// than this, so the registry is not hit on every menu open.
export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

// The background doctor check uses the same interval: tool detection is
// only repeated when the cached result is older than this.
export const DOCTOR_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export function cachePath(root: string): string {
  return path.join(workspaceDir(root), "ui-cache.json");
}

// Small deterministic hash of the sorted module ids. Any change to the
// module set (add, remove, rename) changes the fingerprint.
export function fingerprintModules(
  modules: Pick<LoadedModule, "manifest">[],
): string {
  const ids = modules.map((module) => module.manifest.id).sort();
  let hash = 0x811c9dc5;
  const text = ids.join(",");
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

export async function readUiCache(root: string): Promise<UiCache | null> {
  try {
    const raw = await readFile(cachePath(root), "utf8");
    const parsed = JSON.parse(raw) as UiCache;
    if (typeof parsed !== "object" || parsed === null) return null;
    if (typeof parsed.fingerprint !== "string") return null;
    if (typeof parsed.modules?.total !== "number") return null;
    if (typeof parsed.tools_checked_at !== "string" && parsed.tools_checked_at !== null) {
      parsed.tools_checked_at = null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function writeUiCache(root: string, cache: UiCache): Promise<void> {
  const file = cachePath(root);
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  await writeFile(tmp, `${JSON.stringify(cache, null, 2)}\n`, "utf8");
  await rename(tmp, file);
}

export function buildUiCache(
  version: string,
  modules: Pick<LoadedModule, "manifest">[],
  previous: UiCache | null,
): UiCache {
  const wrappers = modules.filter((module) => module.manifest.kind === "wrapper").length;
  const native = modules.filter((module) => module.manifest.kind === "native").length;
  return {
    version,
    fingerprint: fingerprintModules(modules),
    modules: { total: modules.length, wrappers, native },
    tools: previous?.tools ?? null,
    tools_checked_at: previous?.tools_checked_at ?? null,
    update: previous?.update ?? { status: "unknown", checked_at: null },
    updated_at: new Date().toISOString(),
  };
}

// Read the cache, rebuild it when the module set or the framework
// version changed, and keep the newest update status if a background
// check wrote one in the meantime. Writes only when something changed.
export async function refreshUiCache(
  root: string,
  version: string,
  modules: Pick<LoadedModule, "manifest">[],
  patch?: Partial<Pick<UiCache, "tools" | "tools_checked_at" | "update">>,
): Promise<UiCache> {
  const previous = await readUiCache(root);
  const next = buildUiCache(version, modules, previous);
  if (patch?.tools !== undefined) next.tools = patch.tools;
  if (patch?.tools_checked_at !== undefined) next.tools_checked_at = patch.tools_checked_at;
  if (patch?.update !== undefined) next.update = patch.update;
  const changed =
    previous === null ||
    previous.fingerprint !== next.fingerprint ||
    previous.version !== next.version ||
    JSON.stringify(previous.tools) !== JSON.stringify(next.tools) ||
    (previous.tools_checked_at ?? null) !== (next.tools_checked_at ?? null) ||
    JSON.stringify(previous.update) !== JSON.stringify(next.update);
  if (!changed) return previous as UiCache;
  const current = await readUiCache(root);
  if (
    current !== null &&
    current.update.checked_at !== null &&
    (next.update.checked_at === null || current.update.checked_at > next.update.checked_at)
  ) {
    next.update = current.update;
  }
  await writeUiCache(root, next);
  return next;
}

export async function clearUiCache(root: string): Promise<boolean> {
  try {
    await rm(cachePath(root), { force: true });
    return true;
  } catch {
    return false;
  }
}

export function updateCheckDue(cache: UiCache | null, now = Date.now()): boolean {
  if (cache === null) return true;
  if (cache.update.checked_at === null) return true;
  return now - Date.parse(cache.update.checked_at) >= UPDATE_CHECK_INTERVAL_MS;
}

// The doctor result is fresh when it was checked inside the interval.
// A missing timestamp means no doctor result has ever been cached.
export function doctorCheckDue(cache: UiCache | null, now = Date.now()): boolean {
  if (cache === null) return true;
  if (cache.tools === null) return true;
  if (cache.tools_checked_at === null || cache.tools_checked_at === undefined) return true;
  return now - Date.parse(cache.tools_checked_at) >= DOCTOR_CHECK_INTERVAL_MS;
}

export function mapUpdateStatus(status: {
  update_available: boolean;
  latest: string | null;
}): UpdateStatusValue {
  if (status.latest === null) return "unknown";
  return status.update_available ? "need-updates" : "up-to-date";
}

// Fire and forget. The update check runs in the background, never blocks
// the menu, and a network failure only leaves the status as Unknown.
export function kickOffBackgroundUpdateCheck(
  root: string,
  version: string,
  modules: Pick<LoadedModule, "manifest">[],
): void {
  void (async () => {
    try {
      const cache = await readUiCache(root);
      if (!updateCheckDue(cache)) return;
      const status = await checkForUpdate(version);
      const current = await readUiCache(root);
      const next = buildUiCache(version, modules, current);
      next.update = { status: mapUpdateStatus(status), checked_at: new Date().toISOString() };
      await writeUiCache(root, next);
    } catch {
      // A failed background check must never surface anywhere.
    }
  })();
}
