import { mkdir } from "node:fs/promises";
import path from "node:path";
import { workspaceDir } from "../../core/dist/index.js";

// First run setup, moved here from the old postinstall script so that
// installing from npm stays silent (newer npm blocks install scripts by
// default). Runs on every CLI start, idempotent and silent on success.
// It never installs external tools: wrappers keep working with whatever
// the user already has installed, and missing tools are reported by
// canta doctor.

export const REQUIRED_NODE_MAJOR = 22;

// Returns an error message when the Node.js version is too old, or null
// when it is fine. The caller prints the message and exits.
export function checkNodeVersion(): string | null {
  const major = Number(process.versions.node.split(".")[0]);
  if (!Number.isInteger(major) || major < REQUIRED_NODE_MAJOR) {
    return (
      `Node.js ${REQUIRED_NODE_MAJOR} or newer is required, found ${process.version}. ` +
      "Install a newer Node.js, then run Cantarella again."
    );
  }
  return null;
}

// Creates the runtime workspace and its cache and runs directories.
// The workspace is CANTA_HOME when set, otherwise .cantarella in the
// current directory, the same place the rest of the CLI writes to.
export async function ensureFirstRun(root: string): Promise<void> {
  const workspace = workspaceDir(root);
  for (const dir of [workspace, path.join(workspace, "cache"), path.join(workspace, "runs")]) {
    await mkdir(dir, { recursive: true });
  }
}
