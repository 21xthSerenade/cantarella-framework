import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import http from "node:http";
import {
  CATEGORIES,
  checkForUpdate,
  correlate,
  discoverModules,
  findModule,
  listHistory,
  readRunResults,
  runModule,
  workspaceDir,
  writeReport,
} from "../../core/dist/index.js";
import type { ModuleEvent } from "../../module-sdk/dist/index.js";
import { PAGE } from "./page.js";

const VERSION = "1.22.2";

// PWA manifest: the GUI is served from localhost, which is a secure
// context, so a phone browser can install it with Add to Home screen
// and open it standalone, without the browser top and bottom bars.
const MANIFEST = {
  name: "Cantarella Framework",
  short_name: "Cantarella",
  description: "Cantarella Framework local GUI. Same engine as the canta command line.",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: "#0b0f14",
  theme_color: "#0b0f14",
  icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
};

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#0b0f14"/><path d="M256 72 L416 136 V272 C416 360 344 424 256 448 C168 424 96 360 96 272 V136 Z" fill="none" stroke="#39c5bb" stroke-width="28" stroke-linejoin="round"/><path d="M176 264 L240 328 L344 208" fill="none" stroke="#39c5bb" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

interface Job {
  status: "running" | "completed" | "failed";
  events: ModuleEvent[];
  summary?: string;
  results_path?: string;
  run_id?: string;
  module_id: string;
  module_name: string;
  target: string;
  started_at: string;
}

export interface GuiServerOptions {
  onStop?: () => void;
}

function severityCounts(events: ModuleEvent[]): Record<string, number> {
  const counts: Record<string, number> = { info: 0, low: 0, medium: 0, high: 0, critical: 0 };
  for (const event of events) {
    if (event.type === "finding") counts[event.severity] = (counts[event.severity] ?? 0) + 1;
  }
  return counts;
}

function findingsOf(events: ModuleEvent[]): number {
  return events.filter((event) => event.type === "finding").length;
}

function durationMs(startedAt: string | undefined, finishedAt: string | undefined): number | null {
  if (!startedAt || !finishedAt) return null;
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

function commandExists(command: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(command, ["--version"], { stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("close", () => resolve(true));
  });
}

function sendJson(response: http.ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

const LOCAL_HOSTNAMES = new Set(["127.0.0.1", "localhost", "[::1]"]);

// Loopback peers, including the IPv4-mapped IPv6 form Node reports when
// a server listens on a dual-stack socket.
const LOOPBACK_ADDRESSES = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

function hostnameOf(value: string): string | null {
  try {
    return new URL(`http://${value}`).hostname;
  } catch {
    return null;
  }
}

function isLoopbackPeer(request: http.IncomingMessage): boolean {
  const remote = request.socket.remoteAddress;
  return remote !== undefined && LOOPBACK_ADDRESSES.has(remote);
}

export interface LocalRequestCheck {
  ok: boolean;
  reason?: string;
}

// The GUI can run modules, so binding to loopback is not enough on its own:
// a page the user visits could POST to 127.0.0.1, and DNS rebinding could
// make a foreign hostname resolve here. The socket peer address is the
// real proof of locality: it cannot be faked by DNS rebinding or by a
// page the user visits, so a loopback peer is always local, whatever the
// browser sends in sec-fetch-site. A same-site or cross-site navigation
// from this device is legitimate (the phone browser sends one when the
// GUI is opened from the CLI), and rejecting it only breaks real use. A
// malicious local page is still blocked by the Origin check, and non-JSON
// run requests are still rejected, which also forces a CORS preflight
// that this server never approves. Non-loopback peers keep the strict
// header checks.
export function isLocalRequest(request: http.IncomingMessage): LocalRequestCheck {
  const origin = request.headers.origin;
  if (origin) {
    let originHostname: string | null = null;
    try {
      originHostname = new URL(origin).hostname;
    } catch {
      return { ok: false, reason: "bad Origin header" };
    }
    if (!LOCAL_HOSTNAMES.has(originHostname)) return { ok: false, reason: "non-local Origin" };
  }

  if (isLoopbackPeer(request)) return { ok: true };

  const host = request.headers.host;
  if (!host || !LOCAL_HOSTNAMES.has(hostnameOf(host) ?? "")) {
    return { ok: false, reason: "non-local Host" };
  }

  const fetchSite = request.headers["sec-fetch-site"];
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site" && fetchSite !== "none") {
    return { ok: false, reason: "cross-site fetch" };
  }

  return { ok: true };
}

export function createGuiServer(root: string, options: GuiServerOptions = {}): http.Server {
  const jobs = new Map<string, Job>();
  const onStop = options.onStop ?? (() => process.exit(0));

  return http.createServer(async (request, response) => {
    try {
      const check = isLocalRequest(request);
      if (!check.ok) {
        const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
        console.error(
          `GUI: rejected ${request.method} ${path} (${check.reason}; ` +
            `host=${request.headers.host ?? "-"} origin=${request.headers.origin ?? "-"} ` +
            `sec-fetch-site=${request.headers["sec-fetch-site"] ?? "-"} ` +
            `remote=${request.socket.remoteAddress ?? "-"})`,
        );
        sendJson(response, 403, { error: "Forbidden: local GUI requests only." });
        return;
      }

      const url = new URL(request.url ?? "/", "http://127.0.0.1");

      if (request.method === "GET" && url.pathname === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(PAGE);
        return;
      }

      if (request.method === "GET" && url.pathname === "/manifest.webmanifest") {
        response.writeHead(200, { "content-type": "application/manifest+json; charset=utf-8" });
        response.end(JSON.stringify(MANIFEST));
        return;
      }

      if (request.method === "GET" && url.pathname === "/icon.svg") {
        response.writeHead(200, { "content-type": "image/svg+xml; charset=utf-8" });
        response.end(ICON_SVG);
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/status") {
        const modules = await discoverModules(root);
        const tools = new Map<string, { name: string; command: string; ready: boolean }>();
        for (const { manifest } of modules) {
          for (const tool of manifest.external_tools ?? []) {
            if (!tools.has(tool.command)) {
              tools.set(tool.command, {
                name: tool.name,
                command: tool.command,
                ready: await commandExists(tool.command),
              });
            }
          }
        }
        const updateOff = url.searchParams.get("update") === "0";
        sendJson(response, 200, {
          version: VERSION,
          update_message: updateOff ? "" : (await checkForUpdate(VERSION)).message,
          workspace: workspaceDir(root),
          categories: CATEGORIES,
          modules: modules.map(({ manifest }) => manifest),
          external_tools: [...tools.values()],
          history: await listHistory(root),
        });
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/runs") {
        const limit = Math.max(1, Math.min(200, Number(url.searchParams.get("limit") ?? 50) || 50));
        const history = await listHistory(root, limit);
        const runs: Array<Record<string, unknown>> = [];
        for (const [jobId, job] of jobs.entries()) {
          if (job.status !== "running") continue;
          runs.push({
            run_id: jobId,
            module_id: job.module_id,
            module_name: job.module_name,
            target: job.target,
            status: "running",
            summary: "",
            started_at: job.started_at,
            finished_at: null,
            duration_ms: Date.now() - new Date(job.started_at).getTime(),
            findings: findingsOf(job.events),
            severity_counts: severityCounts(job.events),
          });
        }
        for (const record of history) {
          let events: ModuleEvent[] = [];
          let startedAt: string | undefined;
          try {
            const stored = await readRunResults(root, record.run_id);
            events = (stored.results.events as ModuleEvent[]) ?? [];
            startedAt = (stored.results as { started_at?: string }).started_at;
          } catch {
            events = [];
          }
          runs.push({
            run_id: record.run_id,
            module_id: record.module_id,
            module_name: record.module_name,
            target: record.target,
            status: record.status,
            summary: record.summary,
            started_at: startedAt ?? null,
            finished_at: record.finished_at,
            duration_ms: durationMs(startedAt, record.finished_at),
            findings: findingsOf(events),
            severity_counts: severityCounts(events),
          });
        }
        sendJson(response, 200, { runs });
        return;
      }

      const runMatch = url.pathname.match(/^\/api\/runs\/([^/]+)$/);
      if (request.method === "GET" && runMatch) {
        const runId = decodeURIComponent(runMatch[1]);
        const job = jobs.get(runId);
        if (job && job.run_id) {
          try {
            const stored = await readRunResults(root, job.run_id);
            sendJson(response, 200, stored);
            return;
          } catch {
            // Fall through to the in-memory job data below.
          }
        }
        if (job) {
          sendJson(response, 200, {
            record: {
              run_id: runId,
              module_id: job.module_id,
              module_name: job.module_name,
              target: job.target,
              status: job.status,
              summary: job.summary ?? "",
              finished_at: job.status === "running" ? null : new Date().toISOString(),
              results_path: job.results_path ?? "",
            },
            results: {
              run_id: runId,
              module: { id: job.module_id, name: job.module_name },
              target: job.target,
              status: job.status,
              summary: job.summary ?? "",
              started_at: job.started_at,
              finished_at: null,
              events: job.events,
            },
          });
          return;
        }
        try {
          const stored = await readRunResults(root, runId);
          sendJson(response, 200, stored);
        } catch {
          sendJson(response, 404, { error: "Run not found." });
        }
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/stop") {
        sendJson(response, 200, { ok: true });
        setTimeout(onStop, 100);
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/run") {
        if (!(request.headers["content-type"] ?? "").startsWith("application/json")) {
          sendJson(response, 415, { error: "Expected application/json." });
          return;
        }
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk as Buffer);
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        const modules = await discoverModules(root);
        const loaded = findModule(modules, String(body.module_id ?? ""));
        if (!loaded) {
          sendJson(response, 404, { error: "Module not found." });
          return;
        }
        const jobId = Math.random().toString(36).slice(2, 10);
        const job: Job = {
          status: "running",
          events: [],
          module_id: loaded.manifest.id,
          module_name: loaded.manifest.name,
          target: String(body.target ?? ""),
          started_at: new Date().toISOString(),
        };
        jobs.set(jobId, job);
        void runModule(
          root,
          loaded,
          String(body.target ?? ""),
          body.options ?? {},
          (event) => job.events.push(event),
        ).then(
          (outcome) => {
            job.status = outcome.status;
            job.summary = outcome.summary;
            job.results_path = outcome.resultsPath;
            job.run_id = outcome.runId;
          },
          (error: unknown) => {
            job.status = "failed";
            job.summary = error instanceof Error ? error.message : String(error);
          },
        );
        sendJson(response, 202, { job_id: jobId });
        return;
      }

      const jobMatch = url.pathname.match(/^\/api\/jobs\/([a-z0-9]+)$/);
      if (request.method === "GET" && jobMatch) {
        const job = jobs.get(jobMatch[1]);
        if (!job) {
          sendJson(response, 404, { error: "Job not found." });
          return;
        }
        sendJson(response, 200, job);
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/correlation") {
        const { correlation } = await correlate(root);
        sendJson(response, 200, correlation);
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/report") {
        const format = url.searchParams.get("format") === "html" ? "html" : "markdown";
        const file = await writeReport(root, format, url.searchParams.get("run") ?? undefined);
        response.writeHead(200, {
          "content-type": format === "html" ? "text/html; charset=utf-8" : "text/markdown; charset=utf-8",
        });
        response.end(await readFile(file, "utf8"));
        return;
      }

      sendJson(response, 404, { error: "Not found." });
    } catch (error) {
      sendJson(response, 500, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
}

export async function startGui(root: string, port = 7331): Promise<string> {
  const server = createGuiServer(root);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;
  return `http://127.0.0.1:${actualPort}`;
}
