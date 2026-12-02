import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";

export interface RunRecord {
  run_id: string;
  module_id: string;
  module_name: string;
  target: string;
  status: string;
  summary: string;
  finished_at: string;
  results_path: string;
}

export function workspaceDir(root: string): string {
  return process.env.CANTA_HOME ?? path.join(process.cwd(), ".cantarella");
}

async function openIndex(root: string) {
  const workspace = workspaceDir(root);
  await mkdir(workspace, { recursive: true });
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path.join(workspace, "index.sqlite"));
  db.exec(`
    CREATE TABLE IF NOT EXISTS runs (
      run_id TEXT PRIMARY KEY,
      module_id TEXT NOT NULL,
      module_name TEXT NOT NULL,
      target TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL,
      finished_at TEXT NOT NULL,
      results_path TEXT NOT NULL
    );
  `);
  return db;
}

export async function indexRun(root: string, record: RunRecord): Promise<void> {
  const db = await openIndex(root);
  try {
    db.prepare(
      `INSERT OR REPLACE INTO runs
       (run_id, module_id, module_name, target, status, summary, finished_at, results_path)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      record.run_id,
      record.module_id,
      record.module_name,
      record.target,
      record.status,
      record.summary,
      record.finished_at,
      record.results_path,
    );
  } finally {
    db.close();
  }
}

export async function listHistory(root: string, limit = 20): Promise<RunRecord[]> {
  const db = await openIndex(root);
  try {
    const rows = db
      .prepare("SELECT * FROM runs ORDER BY finished_at DESC LIMIT ?")
      .all(limit) as unknown as RunRecord[];
    if (rows.length > 0) return rows;
  } finally {
    db.close();
  }
  // Fall back to result files for runs created before the index existed.
  const runsDir = path.join(workspaceDir(root), "runs");
  let entries: string[] = [];
  try {
    entries = await readdir(runsDir);
  } catch {
    return [];
  }
  const records: RunRecord[] = [];
  for (const entry of entries.sort().reverse().slice(0, limit)) {
    try {
      const resultsPath = path.join(runsDir, entry, "results.json");
      const results = JSON.parse(await readFile(resultsPath, "utf8"));
      records.push({
        run_id: results.run_id,
        module_id: results.module.id,
        module_name: results.module.name,
        target: results.target,
        status: results.status,
        summary: results.summary,
        finished_at: results.finished_at,
        results_path: resultsPath,
      });
    } catch {
      // Skip incomplete run folders.
    }
  }
  return records;
}

export async function readRunResults(root: string, runId?: string): Promise<{
  record: RunRecord;
  results: Record<string, unknown>;
}> {
  const history = await listHistory(root, 100);
  const record = runId ? history.find((item) => item.run_id === runId) : history[0];
  if (!record) throw new Error(runId ? `Run not found: ${runId}` : "No runs found yet.");
  const results = JSON.parse(await readFile(record.results_path, "utf8"));
  return { record, results };
}
