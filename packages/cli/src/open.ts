import { spawn } from "node:child_process";

export interface OpenerSpec {
  command: string;
  args: string[];
}

export interface AppOpenResult {
  opened: boolean;
  hint?: string;
}

export function isTermuxEnv(env: NodeJS.ProcessEnv): boolean {
  return env.TERMUX_VERSION !== undefined || (env.PREFIX ?? "").includes("com.termux");
}

// The command that opens a URL in the default browser. Pure, so tests
// can check every platform without spawning anything.
export function browserOpener(platform: string, env: NodeJS.ProcessEnv, url: string): OpenerSpec | null {
  if (isTermuxEnv(env)) return { command: "termux-open-url", args: [url] };
  if (platform === "darwin") return { command: "open", args: [url] };
  if (platform === "win32") return { command: "cmd", args: ["/c", "start", "", url] };
  if (platform === "linux" || platform === "freebsd" || platform === "openbsd") {
    return { command: "xdg-open", args: [url] };
  }
  return null;
}

// App mode: open the GUI in a standalone window without browser chrome.
// On desktop this uses the browser's app mode, which is the same
// experience as the installed PWA. On Android the CLI cannot force the
// installed PWA open, the OS decides, so the best effort is the app
// chooser (termux-open), which may offer the installed PWA, plus a
// hint to launch it from the home screen icon.
export function appOpener(
  platform: string,
  env: NodeJS.ProcessEnv,
  url: string,
): { mode: "app-window" | "chooser" | "hint"; spec?: OpenerSpec; hint?: string } {
  if (isTermuxEnv(env)) {
    return {
      mode: "chooser",
      spec: { command: "termux-open", args: [url] },
      hint: "If the PWA is installed, pick it in the chooser. Otherwise launch it from the home screen icon.",
    };
  }
  if (platform === "darwin") {
    return { mode: "app-window", spec: { command: "open", args: ["-a", "Google Chrome", "--args", `--app=${url}`] } };
  }
  if (platform === "win32") {
    return { mode: "app-window", spec: { command: "cmd", args: ["/c", "start", "", "chrome", `--app=${url}`] } };
  }
  if (platform === "linux" || platform === "freebsd" || platform === "openbsd") {
    return { mode: "app-window", spec: { command: "google-chrome", args: [`--app=${url}`] } };
  }
  return { mode: "hint", hint: "App mode is not available on this platform. Open the URL in the browser instead." };
}

export function parseGuiArgs(args: string[]): { port: number; app: boolean } {
  let port = 7331;
  let app = false;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--port") port = Number(args[i + 1] ?? port) || port;
    if (args[i] === "--app") app = true;
  }
  return { port, app };
}

function runDetached(spec: OpenerSpec): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(spec.command, spec.args, { detached: true, stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("spawn", () => {
      child.unref();
      resolve(true);
    });
  });
}

export async function openInBrowser(
  url: string,
  platform: string = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  const spec = browserOpener(platform, env, url);
  if (!spec) return false;
  return runDetached(spec);
}

export async function openInApp(
  url: string,
  platform: string = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): Promise<AppOpenResult> {
  const picked = appOpener(platform, env, url);
  if (picked.mode === "hint" || !picked.spec) return { opened: false, hint: picked.hint };
  const opened = await runDetached(picked.spec);
  if (!opened) {
    return {
      opened: false,
      hint:
        picked.mode === "chooser"
          ? "Could not open the app chooser. If the PWA is installed, launch it from the home screen icon."
          : "Could not open the browser in app mode. Open the URL in the browser instead.",
    };
  }
  return { opened: true, hint: picked.hint };
}
