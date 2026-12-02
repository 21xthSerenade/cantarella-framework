# Cantarella Framework

Cantarella is a modular security framework with a clean interactive CLI and a local GUI. The core manages modules, targets, runs, results, and reports. Modules do the actual work, either as native modules or as wrappers around mature external tools.

> Phase 4 correlation and blue team: interactive CLI and local GUI sharing one engine, result correlation with a target map, run diffs, log analysis and IOC extraction modules, report templates, and a third-party module ecosystem with checksums.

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
node packages/cli/dist/cli.js run network/port-scanner --target 127.0.0.1 --ports 22,80,443
node packages/cli/dist/cli.js run recon/subdomain-finder --target example.com
node packages/cli/dist/cli.js run network/nmap --target 127.0.0.1
node packages/cli/dist/cli.js history
node packages/cli/dist/cli.js report
node packages/cli/dist/cli.js report --format html
node packages/cli/dist/cli.js update tools
node packages/cli/dist/cli.js gui
node packages/cli/dist/cli.js modules create recon/my-module --template python
node packages/cli/dist/cli.js modules install ./path/to/module
node packages/cli/dist/cli.js modules install npm:some-cantarella-module
node packages/cli/dist/cli.js modules verify
node packages/cli/dist/cli.js correlate
node packages/cli/dist/cli.js diff
node packages/cli/dist/cli.js report --template pentest
node packages/cli/dist/cli.js run blue-team/log-analyzer --target ./auth.log
node packages/cli/dist/cli.js run threat-intel/ioc-extractor --target ./notes.txt
```

Run results are saved as human-readable JSON under `.cantarella/runs/`, indexed in `.cantarella/index.sqlite`, with the raw module output kept beside them as evidence. Reports are written to `.cantarella/reports/`.

## CLI

Running `canta` without arguments opens the interactive console. Use number keys, the up and down arrow keys, `j`/`k`, and Enter to choose. Press `q` to exit.

All user-facing text is in English.

## Layout

```text
packages/
  core/        module discovery, validation, runner, categories
  cli/         the canta command
  gui/         local web GUI
  module-sdk/  manifest types and contract helpers
modules/
  hello-module/
  network-port-scanner/
  recon-subdomain-finder/
  wrapper-nmap/
docs/
  module-contract.md
tests/
```

## Safety

Use Cantarella only on systems you own or are authorized to test. Risky branches carry an informative risk label in the CLI and GUI.
