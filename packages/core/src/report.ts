import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { readRunResults, workspaceDir } from "./store.js";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function writeReport(
  root: string,
  format: "markdown" | "html",
  runId?: string,
): Promise<string> {
  const { record, results } = await readRunResults(root, runId);
  const events = Array.isArray(results.events) ? results.events : [];
  const reportsDir = path.join(workspaceDir(root), "reports");
  await mkdir(reportsDir, { recursive: true });

  if (format === "markdown") {
    const lines = [
      `# Cantarella Report`,
      "",
      `- Run: ${record.run_id}`,
      `- Module: ${record.module_name} (${record.module_id})`,
      `- Target: ${record.target || "-"}`,
      `- Status: ${record.status}`,
      `- Finished: ${record.finished_at}`,
      "",
      `## Summary`,
      "",
      record.summary,
      "",
      `## Events`,
      "",
      "```json",
      JSON.stringify(events, null, 2),
      "```",
      "",
    ];
    const file = path.join(reportsDir, `${record.run_id}.md`);
    await writeFile(file, lines.join("\n"), "utf8");
    return file;
  }

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Cantarella Report</title></head>
<body>
<h1>Cantarella Report</h1>
<ul>
<li>Run: ${escapeHtml(record.run_id)}</li>
<li>Module: ${escapeHtml(record.module_name)} (${escapeHtml(record.module_id)})</li>
<li>Target: ${escapeHtml(record.target || "-")}</li>
<li>Status: ${escapeHtml(record.status)}</li>
<li>Finished: ${escapeHtml(record.finished_at)}</li>
</ul>
<h2>Summary</h2>
<p>${escapeHtml(record.summary)}</p>
<h2>Events</h2>
<pre>${escapeHtml(JSON.stringify(events, null, 2))}</pre>
</body>
</html>
`;
  const file = path.join(reportsDir, `${record.run_id}.html`);
  await writeFile(file, html, "utf8");
  return file;
}
