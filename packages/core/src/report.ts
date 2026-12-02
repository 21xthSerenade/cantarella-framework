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

export type ReportTemplate = "standard" | "pentest" | "audit" | "incident" | "bug-bounty";

const TEMPLATE_SECTIONS: Record<ReportTemplate, string[]> = {
  standard: [],
  pentest: ["Scope", "Methodology", "Findings", "Recommendations"],
  audit: ["Scope", "Controls reviewed", "Findings", "Recommendations"],
  incident: ["Timeline", "Indicators", "Impact", "Containment", "Lessons learned"],
  "bug-bounty": ["Summary", "Steps to reproduce", "Impact", "Suggested fix"],
};

export async function writeReport(
  root: string,
  format: "markdown" | "html",
  runId?: string,
  template: ReportTemplate = "standard",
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
      ...TEMPLATE_SECTIONS[template].flatMap((section) => [`## ${section}`, "", "_To be completed._", ""]),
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
<p>Template: ${template}</p>
<h2>Summary</h2>
<p>${escapeHtml(record.summary)}</p>
${TEMPLATE_SECTIONS[template].map((section) => `<h2>${section}</h2><p><em>To be completed.</em></p>`).join("\n")}
<h2>Events</h2>
<pre>${escapeHtml(JSON.stringify(events, null, 2))}</pre>
</body>
</html>
`;
  const file = path.join(reportsDir, `${record.run_id}.html`);
  await writeFile(file, html, "utf8");
  return file;
}
