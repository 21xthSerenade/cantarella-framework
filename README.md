# Cantarella Framework

Cantarella is a modular security framework with a clean interactive CLI and a local GUI. The core manages modules, targets, runs, results, and reports. Modules do the actual work, either as native modules or as wrappers around mature external tools.

> Phase 0 scaffold: the repository structure, module contract, hello module, and basic CLI are in place. The GUI, SQLite index, report exporters, and real security modules come next.

## Quick start

```bash
npm install
npm run build
npm start
```

Direct commands:

```bash
node packages/cli/dist/cli.js modules list
node packages/cli/dist/cli.js modules info hello
node packages/cli/dist/cli.js run hello --target example.com
node packages/cli/dist/cli.js doctor
node packages/cli/dist/cli.js update tools
```

Run results are saved as human-readable JSON under `.cantarella/runs/`, with the raw module output kept beside them as evidence.

## CLI

Running `canta` without arguments opens the interactive console. Use number keys, the up and down arrow keys, `j`/`k`, and Enter to choose. Press `q` to exit.

All user-facing text is in English.

## Layout

```text
packages/
  core/        module discovery, validation, runner, categories
  cli/         the canta command
  gui/         local web GUI (planned)
  module-sdk/  manifest types and contract helpers
modules/
  hello-module/
docs/
  module-contract.md
tests/
```

## Safety

Use Cantarella only on systems you own or are authorized to test. Risky branches carry an informative risk label in the CLI and GUI.
