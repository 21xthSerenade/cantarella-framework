# FAQ

## Install and setup

### What do I need to run Cantarella?

Node.js 22 or newer. Check with `node --version`. External tools are installed separately through your system package manager. Cantarella never installs them for you.

### How do I install it?

```bash
npm install -g cantarella-framework
canta doctor
canta
```

See [Getting Started](Getting-Started.md) for the source install and Linux notes.

### `canta doctor` says many tools are missing. Is that a problem?

No. Doctor reports on all 127 external tools declared by the wrapper modules. On a fresh machine most of them are missing, and that is normal. Install only the tools you need, through your system package manager, and run `canta doctor` again. Native modules need no external binary at all.

### Does Cantarella work on Windows or macOS?

The core and the GUI run on any system with Node.js 22 or newer. Wrapper modules depend on their external tools, and many of those tools are Linux first, so the full module set works best on Linux (including Termux on Android, Kali, Parrot, and BlackArch). Native modules work everywhere.

### How do I update?

```bash
canta update core
```

This updates Cantarella itself from npm. External tools are updated by you through your system package manager. `canta update tools` checks the internal tools for updates.

### How do I uninstall?

```bash
npm uninstall -g cantarella-framework
```

Your workspace (`.cantarella/` in each directory you used, or `CANTA_HOME`) is left untouched. Delete it by hand if you want it gone.

## Using it

### Where do I start?

Run `canta`, pick a category from the menu, pick a module, and run it on a target you own. Or run one module directly: `canta run recon/subdomain-finder --target example.com`. The [Getting Started](Getting-Started.md) page walks through it step by step.

### Where do results go?

Every run saves under `.cantarella/runs/<run-id>/`: `results.json` with the structured results and `raw-output.txt` with the raw output as evidence. The SQLite index at `.cantarella/index.sqlite` powers `canta history`. Build reports with `canta report`.

### What is the difference between the CLI and the GUI?

Nothing under the hood. They share one engine and one module set. The CLI is faster for single runs and scripting. The GUI is better for browsing modules, watching long runs, and reading complete logs with timelines. Use whichever fits the moment.

### Can I install the GUI as an app?

Yes. Open the GUI in Brave or Chrome on your phone and choose **Add to Home screen**, or choose **Install** on desktop Chrome or Edge. After that, launch it from the home screen icon like a real app. You can also open it in app mode from the console: pick **Open in PWA** on the GUI screen, or run `canta gui --app`.

### Why does the GUI have no login?

It is local only by design. It binds to `127.0.0.1` and only accepts connections from the same device, so a login would add nothing. Never expose it publicly. There is no account, no cloud, and no telemetry.

### The browser shows a JSON error instead of the GUI. What happened?

Make sure you opened http://127.0.0.1:7331 exactly, and that the GUI server is running. The server rejects requests that are not local. If you see `Port 7331 is already in use`, another GUI is already running: open http://127.0.0.1:7331 directly, stop the old server, or start with a different port (`canta gui --port 7332`).

### The GUI status in the console says `stopped`. Is that a bug?

No. The server starts only when you open the GUI. Before that, the status reads `stopped` on purpose. Pick **Open in browser** or **Open in PWA** and it flips to `running`.

### Can I run Cantarella on my phone?

Yes, in Termux. Install Node.js 22 or newer, install the package with npm, run `canta` for the console or `canta gui` for the GUI, and open http://127.0.0.1:7331 in the phone browser. The console menu switches to scroll mode on narrow screens automatically.

## Modules

### What is a wrapper module?

A wrapper runs a mature external tool (Nmap, Nuclei, Subfinder, and the rest) and normalizes its output into Cantarella events. The tool itself is installed and updated by you. If the tool is missing, the module fails with a clear error naming the binary to install.

### What is a native module?

A module written for Cantarella that does the work itself, usually by calling a local API or a small local implementation. It needs no external binary.

### How do I write my own module?

Start from a template (`canta modules create recon/my-module --template python`), then read [Writing Modules](Writing-Modules.md). A module is a folder with a `module.json` manifest and an entry file. The entry reads one JSON run request from stdin and writes JSON Lines events to stdout. That is the whole contract.

### Can I install third party modules?

Yes: `canta modules install ./path/to/module` or `canta modules install npm:some-cantarella-module`. Verify them with `canta modules verify`. Modules are code, so only install modules you trust.

### Why does a module say `risk: high`?

Risk labels are informative. They tell you what a module can do before you run it. The exploitation category is marked high risk as a whole, and wrappers for aggressive tools carry the risk of the tool they wrap. The labels do not add blocking steps.

## Safety and scope

### Is Cantarella legal to use?

Cantarella is a tool. What matters is the target. Only test systems you own or are authorized to test, and follow the rules of the program or engagement you are working under. Never point it at a target you do not have permission to test.

### Does Cantarella phone home or collect data?

No. There is no account, no telemetry, and nothing leaves your machine. Run results can contain sensitive target data, so keep `.cantarella/` private.

### Do secret scanning modules store the secrets they find?

No. They report the detector, the file, and the line only. The raw secret value is never stored in results.

## Contributing

### How do I contribute?

One module, one fix, or one doc improvement per pull request. New modules follow the [module contract](../docs/module-contract.md) and need a contract test in `tests/contract.test.mjs`. Run `npm test` before you open a pull request. All tests must pass.

### Where do I report a bug?

Open an issue on GitHub at https://github.com/21xthSerenade/cantarella-framework/issues with the version (`canta --version`), what you ran, and what you expected.
