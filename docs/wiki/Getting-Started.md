# Getting Started

This page takes you from zero to your first module run in about five minutes.

## What you need

- **Node.js 22 or newer.** Check with `node --version`. Cantarella refuses to start on older versions.
- **A package manager for external tools.** The wrapper modules call real tools such as Nmap and Nuclei. Cantarella never installs them for you. On Debian, Ubuntu, Kali, or Parrot use `apt`; on Arch or BlackArch use `pacman`. Install the tools you need as you need them.
- **A target you are allowed to test.** Your own lab, your own servers, or a program that explicitly authorizes testing. Never point Cantarella at a target you do not own or have written permission to test.

## Install

From npm (recommended):

```bash
npm install -g cantarella-framework
```

From source:

```bash
git clone https://github.com/21xthSerenade/cantarella-framework.git
cd cantarella-framework
npm install
npm run build
node packages/cli/dist/cli.js doctor
```

Full details, including Linux notes, are in [docs/installation.md](../docs/installation.md).

## Check your setup

```bash
canta doctor
```

Doctor checks the Node.js version, the workspace and cache directories, and every external tool declared by the wrapper modules (127 tools). It reports how many are ready and which are missing. Missing tools are normal on a fresh machine. Install the ones you need through your system package manager and run `canta doctor` again.

The console also runs doctor automatically in the background when it starts, and the header updates when the result lands.

## Open the console

```bash
canta
```

The interactive console opens with a banner, an info block (version, module totals, external tools readiness, workspace, update status), and the main menu with all 22 module categories. Use the arrow keys or `j` and `k` to move, number keys to jump, Enter to select, and `q` or Esc to go back. Press `/` anywhere to open the command palette. The [CLI Guide](CLI-Guide.md) covers all of this in detail.

## Run your first module

From the terminal, without opening the console:

```bash
canta run recon/subdomain-finder --target example.com
canta run network/nmap --target 127.0.0.1
```

From inside the console, type at the `canta >` prompt:

```text
run recon/subdomain-finder example.com
```

A run prints progress events while it works, then a summary. Modules that find things print findings with a severity each. A wrapper whose external tool is missing prints a clear error telling you which binary to install.

## Try the GUI

```bash
canta gui
```

Open http://127.0.0.1:7331 in your browser. The Dashboard shows live stats, a Quick Run box, and your history. The [GUI Guide](GUI-Guide.md) walks through every page, including how to install the GUI as a PWA on your phone.

## Where results go

Every run saves its results under `.cantarella/` in the directory where you ran the command (or under `CANTA_HOME` when that environment variable is set):

- `.cantarella/runs/<run-id>/results.json`: human readable structured results.
- `.cantarella/runs/<run-id>/raw-output.txt`: the raw stdout and stderr, kept as evidence.
- `.cantarella/index.sqlite`: a SQLite index over all runs.
- `.cantarella/reports/`: reports written by `canta report`.

See what you have run and build a report:

```bash
canta history
canta report
canta report --format html
```

## Update

```bash
canta update core
```

This updates Cantarella itself from npm. External tools are updated by you through your system package manager. `canta update tools` checks the internal tools for updates.

## Uninstall

```bash
npm uninstall -g cantarella-framework
```

Your workspace (`.cantarella/` in each directory you used, or `CANTA_HOME`) is left untouched. Delete it by hand if you want it gone.

## Next steps

- [CLI Guide](CLI-Guide.md): master the console.
- [GUI Guide](GUI-Guide.md): master the web GUI.
- [Modules](Modules.md): see all 22 categories and what each one holds.
- [FAQ](FAQ.md): answers to the common first questions.
