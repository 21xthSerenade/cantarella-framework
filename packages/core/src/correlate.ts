import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { listHistory, workspaceDir, type RunRecord } from "./store.js";

export interface Correlation {
  generated_at: string;
  runs: number;
  hosts: string[];
  open_ports: Array<{ host: string; port: number; service?: string }>;
  subdomains: string[];
  findings: Array<{ title: string; severity?: string; module_id: string; target: string }>;
  nodes: Array<{ id: string; type: string; label: string }>;
  edges: Array<{ from: string; to: string; relation: string }>;
}

async function loadResults(record: RunRecord): Promise<Record<string, any>> {
  try {
    return JSON.parse(await readFile(record.results_path, "utf8"));
  } catch {
    return {};
  }
}

export async function correlate(root: string): Promise<{ correlation: Correlation; jsonPath: string; mapPath: string }> {
  const history = await listHistory(root, 200);
  const hosts = new Set<string>();
  const subdomains = new Set<string>();
  const openPorts = new Map<string, { host: string; port: number; service?: string }>();
  const findings: Correlation["findings"] = [];
  const nodes = new Map<string, { id: string; type: string; label: string }>();
  const edges: Correlation["edges"] = [];
  const addNode = (id: string, type: string, label: string) => {
    if (!nodes.has(id)) nodes.set(id, { id, type, label });
  };

  for (const record of history) {
    const results = await loadResults(record);
    const target = record.target;
    if (target && !target.includes("/") && !target.includes("\\")) {
      hosts.add(target);
      addNode(`host:${target}`, "host", target);
    }
    for (const event of results.events ?? []) {
      const data = event.data ?? {};
      for (const port of data.open_ports ?? []) {
        const value = typeof port === "number" ? { port } : port;
        const host = data.target ?? target;
        openPorts.set(`${host}:${value.port}`, { host, port: value.port, service: value.service });
        addNode(`host:${host}`, "host", host);
        addNode(`port:${host}:${value.port}`, "service", `${value.port}${value.service ? `/${value.service}` : ""}`);
        edges.push({ from: `host:${host}`, to: `port:${host}:${value.port}`, relation: "exposes" });
      }
      for (const item of data.subdomains ?? []) {
        subdomains.add(item.host);
        addNode(`host:${item.host}`, "host", item.host);
        if (data.domain) {
          addNode(`host:${data.domain}`, "host", data.domain);
          edges.push({ from: `host:${data.domain}`, to: `host:${item.host}`, relation: "has subdomain" });
        }
      }
      if (event.type === "finding") {
        findings.push({
          title: event.title ?? "Finding",
          severity: event.severity,
          module_id: record.module_id,
          target,
        });
      }
    }
  }

  const correlation: Correlation = {
    generated_at: new Date().toISOString(),
    runs: history.length,
    hosts: [...hosts].sort(),
    open_ports: [...openPorts.values()].sort((a, b) => a.host.localeCompare(b.host) || a.port - b.port),
    subdomains: [...subdomains].sort(),
    findings,
    nodes: [...nodes.values()],
    edges,
  };

  const directory = workspaceDir(root);
  await mkdir(directory, { recursive: true });
  const jsonPath = path.join(directory, "correlation.json");
  await writeFile(jsonPath, `${JSON.stringify(correlation, null, 2)}\n`, "utf8");

  const mermaid = ["graph LR"];
  const safe = (id: string) => id.replace(/[^a-zA-Z0-9]/g, "_");
  for (const node of correlation.nodes) mermaid.push(`  ${safe(node.id)}["${node.label}"]`);
  for (const edge of correlation.edges) mermaid.push(`  ${safe(edge.from)} -->|${edge.relation}| ${safe(edge.to)}`);
  const mapPath = path.join(directory, "target-map.md");
  await writeFile(
    mapPath,
    `# Target Map\n\nGenerated: ${correlation.generated_at}\n\n\`\`\`mermaid\n${mermaid.join("\n")}\n\`\`\`\n`,
    "utf8",
  );
  return { correlation, jsonPath, mapPath };
}

function extractSets(results: Record<string, any>): { ports: Set<string>; subdomains: Set<string> } {
  const ports = new Set<string>();
  const subdomains = new Set<string>();
  for (const event of results.events ?? []) {
    for (const port of event.data?.open_ports ?? []) {
      ports.add(String(typeof port === "number" ? port : port.port));
    }
    for (const item of event.data?.subdomains ?? []) subdomains.add(item.host);
  }
  return { ports, subdomains };
}

export async function diffRuns(
  root: string,
  olderId?: string,
  newerId?: string,
): Promise<{ older: RunRecord; newer: RunRecord; added_ports: string[]; removed_ports: string[]; added_subdomains: string[]; removed_subdomains: string[] }> {
  const history = await listHistory(root, 200);
  const newer = newerId ? history.find((item) => item.run_id === newerId) : history[0];
  const older = olderId
    ? history.find((item) => item.run_id === olderId)
    : history.find(
        (item) =>
          newer && item.run_id !== newer.run_id && item.module_id === newer.module_id && item.target === newer.target,
      );
  if (!older || !newer) throw new Error("Two comparable runs are required for a diff.");
  const before = extractSets(await loadResults(older));
  const after = extractSets(await loadResults(newer));
  const diff = (a: Set<string>, b: Set<string>) => [...b].filter((item) => !a.has(item)).sort();
  return {
    older,
    newer,
    added_ports: diff(before.ports, after.ports),
    removed_ports: diff(after.ports, before.ports),
    added_subdomains: diff(before.subdomains, after.subdomains),
    removed_subdomains: diff(after.subdomains, before.subdomains),
  };
}
