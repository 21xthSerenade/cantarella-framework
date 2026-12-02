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
  runModule,
  writeReport,
} from "../../core/dist/index.js";
import type { ModuleEvent } from "../../module-sdk/dist/index.js";
import { PAGE } from "./page.js";

interface Job {
  status: "running" | "completed" | "failed";
  events: ModuleEvent[];
  summary?: string;
  results_path?: string;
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

function hostnameOf(value: string): string | null {
  try {
    return new URL(`http://${value}`).hostname;
  } catch {
    return null;
  }
}

// The GUI can run modules, so binding to loopback is not enough on its own:
// a page the user visits could POST to 127.0.0.1, and DNS rebinding could
// make a foreign hostname resolve here. Reject non-local Host headers,
// cross-origin requests, and non-JSON run requests (which also forces a
// CORS preflight that this server never approves).
function isLocalRequest(request: http.IncomingMessage): boolean {
  const host = request.headers.host;
  if (!host || !LOCAL_HOSTNAMES.has(hostnameOf(host) ?? "")) return false;

  const origin = request.headers.origin;
  if (origin) {
    let originHostname: string | null = null;
    try {
      originHostname = new URL(origin).hostname;
    } catch {
      return false;
    }
    if (!LOCAL_HOSTNAMES.has(originHostname)) return false;
  }

  const fetchSite = request.headers["sec-fetch-site"];
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;

  return true;
}

export function createGuiServer(root: string): http.Server {
  const jobs = new Map<string, Job>();

  return http.createServer(async (request, response) => {
    try {
      if (!isLocalRequest(request)) {
        sendJson(response, 403, { error: "Forbidden: local GUI requests only." });
        return;
      }

      const url = new URL(request.url ?? "/", "http://127.0.0.1");

      if (request.method === "GET" && url.pathname === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(PAGE);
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
        sendJson(response, 200, {
          version: "0.11.0",
          update_message: (await checkForUpdate("0.11.0")).message,
          categories: CATEGORIES,
          modules: modules.map(({ manifest }) => manifest),
          external_tools: [...tools.values()],
          history: await listHistory(root),
        });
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
        const job: Job = { status: "running", events: [] };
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
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;
  return `http://127.0.0.1:${actualPort}`;
}
