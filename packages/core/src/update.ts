import { spawn } from "node:child_process";

export interface UpdateStatus {
  current: string;
  latest: string | null;
  update_available: boolean;
  message: string;
}

function compareVersions(a: string, b: string): number {
  const left = a.split(".").map((part) => Number(part) || 0);
  const right = b.split(".").map((part) => Number(part) || 0);
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return 0;
}

export async function checkForUpdate(current: string): Promise<UpdateStatus> {
  const registry = process.env.CANTA_REGISTRY_URL ?? "https://registry.npmjs.org/cantarella-framework/latest";
  try {
    const response = await fetch(registry, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as { version?: string };
    const latest = data.version ?? null;
    const available = latest !== null && compareVersions(latest, current) > 0;
    return {
      current,
      latest,
      update_available: available,
      message: available
        ? `Update available: ${current} -> ${latest}. Run canta update core.`
        : "Cantarella is up to date.",
    };
  } catch {
    return {
      current,
      latest: null,
      update_available: false,
      message: "Update check skipped (offline or registry unreachable).",
    };
  }
}

export function installLatest(): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn("npm", ["install", "-g", "cantarella-framework@latest"], {
      stdio: "inherit",
    });
    child.on("error", () => resolve(1));
    child.on("close", (code) => resolve(code ?? 1));
  });
}
