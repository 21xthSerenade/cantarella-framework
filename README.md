# Cantarella Framework

![Cantarella Framework](docs/assets/social-preview.png)

[![npm version](https://img.shields.io/npm/v/cantarella-framework.svg)](https://www.npmjs.com/package/cantarella-framework)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D%2022-brightgreen.svg)](https://nodejs.org/)
[![GitHub release](https://img.shields.io/github/v/release/21xthSerenade/cantarella-framework)](https://github.com/21xthSerenade/cantarella-framework/releases)

> **One framework, many branches.**
>

Cantarella is a modular security framework with an interactive terminal console and a local web GUI that share one engine. It ships **186 modules across 22 categories**: 127 wrappers around mature external tools and 59 native modules written for Cantarella. Every module follows the same contract, every run is stored as structured evidence, and every result can be exported as a report.

## What it is

Cantarella is a workbench for security testing. Pick a module, pick a target, run it, and get structured results with the raw output kept beside them as evidence. It is built for:

- **Security researchers and bug bounty hunters** who run the same tools every day and want one console, one result format, and one history.
- **Blue teams and SOC analysts** who need hardening checks, log analysis, and incident response tooling in one place.
- **Developers and DevSecOps engineers** who want code audit, secret scanning, container checks, and IaC checks from the terminal.
- **Students and lab builders** who want a safe, local way to learn security tooling with clear risk labels on everything.

## What it is not

- It is **not** a scanner you point at the internet. Cantarella has no targets of its own. You choose the target, and you are responsible for only testing systems you own or are authorized to test.
- It is **not** a replacement for the tools it wraps. Wrappers run the real tools (Nmap, Nuclei, Subfinder, and the rest) and normalize their output. The tools themselves are installed with `canta install` when you ask for them, never silently by the framework.
- It is **not** a cloud service. Everything runs locally on your machine. The GUI binds to `127.0.0.1` only and has no login, so never expose it publicly.

## Features

- **186 modules in 22 categories**, from recon and OSINT to forensics, incident response, and exploitation.
- **Interactive CLI (`canta`)**: an adaptive menu that becomes a two column grid on wide terminals and a scrollable list on narrow ones, a working `canta >` prompt, a `/` command palette, and a Miku teal banner.
- **Local web GUI (`canta gui`)**: a full dashboard, a three panel category browser, an All Modules page with filters, complete run logs with timelines, and a live clock. Installable as a PWA from the browser.
- **Auto doctor on startup**: the CLI detects your external tools in the background and shows how many are ready in the header.
- **One module contract**: every module is a folder with `module.json` and an entry file. The core sends one JSON run request on stdin, the module replies with JSON Lines events on stdout.
- **Structured results**: every run is saved under `.cantarella/runs/` as human readable JSON with the raw output kept as evidence, indexed in `.cantarella/index.sqlite`.
- **Reporting**: export results to Markdown, HTML, CSV, DOCX, PDF, and SARIF from one report model.
- **Third party modules**: install modules from a folder or from npm, verify them by SHA-256 checksum, and write your own in Node.js, Python, Go, or TypeScript.
- **Risk labels everywhere**: every category and module carries an informative risk label (`info`, `low`, `medium`, `high`, `critical`) so you always know what a module can do before you run it.

## Quick start

Requires **Node.js 22 or newer**. Install from npm and open the console:

```bash
npm install -g cantarella-framework
canta doctor
canta
```

Or run the GUI directly:

```bash
canta gui
```

Then open http://127.0.0.1:7331 in your browser. The GUI is local only. See [docs/installation.md](docs/installation.md) for the source install and Linux notes.

### Run your first module

From the terminal, without opening the console:

```bash
canta run recon/subdomain-finder --target example.com
canta run web/nuclei --target https://example.com
canta run network/nmap --target 127.0.0.1
canta history
canta report --format html
```

From inside the console, type at the `canta >` prompt:

```text
run recon/subdomain-finder example.com
doctor
gui
help
exit
```

## The CLI console

Run `canta` with no arguments to open the interactive console.

### Main menu

The main menu lists all 22 module categories, then Help, Update, Settings, GUI, and Exit. Navigation:

- **Arrow keys** (up and down, plus left and right in two column grid mode), or `j` and `k`.
- **Number keys** jump straight to an item.
- **`/`** opens the command palette: a filterable list of all 22 categories, all 186 modules, and the built in commands. Type to filter, use arrows to pick, Enter to jump, Esc to close.
- **Esc** goes back. **Ctrl+C** on the main menu shows the GoodBye screen and exits.

The menu adapts to your terminal. On a wide terminal it shows a two column grid with full arrow key navigation. On a narrow terminal (for example Termux in portrait) it switches to a scrollable single column with a "more below" indicator, and left and right arrows are disabled automatically. Resizing the terminal re-renders the menu live and keeps your selection.

The header shows the version, the author, the module totals with the wrappers and native split, the external tools readiness from the latest doctor check, the workspace, and the update status. The banner and the header appear only on the main menu and are served from a cache that refreshes when the module set changes or when you run `canta doctor`. The update check always runs in the background and never blocks startup or module runs.

### The `canta >` prompt

The prompt at the bottom of the console is a real command line. Type a command and press Enter:

| Command | What it does |
| --- | --- |
| `help` | Show the help screen |
| `doctor` | Check the local setup and external tools |
| `modules list` | List installed modules |
| `run <module> <target>` | Run a module on a target |
| `install` | Open the tool install picker |
| `update tools` | Update tools installed by `canta install` |
| `update core` | Update Cantarella itself from npm |
| `gui` | Open the GUI info screen |
| `settings` | Show workspace, cache, and version info |
| `exit` / `quit` | Leave the console |

Unknown commands print a short message instead of failing. Press Esc at the prompt to go back to menu navigation.

### The GUI screen

Picking **GUI** from the menu, or typing `gui` at the prompt, opens the GUI info screen. The banner, the info block, and the bottom bar stay in place; only the menu text is replaced by the GUI info: the URL, the port, and the live status, plus four choices:

1. **Open in browser**: opens the GUI in your default browser.
2. **Open in PWA**: opens the GUI in app mode (a standalone window without browser chrome on desktop, or the installed PWA on mobile).
3. **Stop GUI**: stops the GUI server and returns to the main menu.
4. **Back to menu**: leaves the GUI server running and returns to the main menu.

The GUI server starts only when you open it. Before that, the status reads `stopped`. While the GUI runs, **Ctrl+C stops only the GUI server** and returns you to the main menu; the console keeps running. If you stop the GUI from the web page instead, the console screen updates its status to `stopped` on its own. Quitting the console stops a still running GUI server.

### Doctor

`canta doctor` checks the local setup: the Node.js version, the workspace and cache directories, and every external tool declared by the wrapper modules (127 tools). It reports how many are ready and which are missing. The console also runs doctor automatically in the background on startup and refreshes the header when the result lands.

### Installing external tools

`canta install` installs the external tools the wrapper modules need, from the **Install tools** menu item or the command line. Every tool shows its exact install source before anything runs (for example `nuclei <- Go`, `nmap <- brew`), and every command is shown and confirmed first. Nothing is installed silently, and privileged steps are never run without explicit confirmation.

```bash
canta install                  # open the interactive picker
canta install nuclei httpx     # install tools by command name
canta install --category recon # install the tools of one category
canta install --all            # install all missing tools (can be large)
canta update tools             # update tools installed by canta
canta update tools --all       # update every detected tool that has a recipe
```

Installs work on Linux, macOS, and Termux. On Windows, Cantarella installs inside WSL only: if WSL is missing it guides you to install WSL with Kali or Ubuntu first. Tools that need real hardware (wifi tools), a GPU, a commercial license, or an API key say so in the picker before you install them. Tools installed by `canta` are recorded in the workspace, so `canta update tools` knows what to update, and GitHub release binaries are verified against their published checksums where the project publishes them.

## The web GUI

Start it from the console (menu item **GUI**, or `gui` at the prompt) or directly:

```bash
canta gui
canta gui --port 7331
canta gui --app
```

Then open http://127.0.0.1:7331. The `--app` flag opens the GUI in app mode instead of the browser.

### Pages

- **Dashboard**: live stats (modules, wrappers, native, external tools ready), usage chart, most used modules, a Quick Run box, the persistent run output, and clickable history. The output is never cleared when you switch pages; it is cleared only when you start another run. A live clock (time and date) sits in the top bar.
- **Categories**: a three panel browser. Pick a category on the left, see its modules in the middle with risk and kind badges, and see the external tools those modules use on the right with their ready status. On mobile the categories become an accordion: tap a category to expand its modules inline.
- **All Modules**: every module in one searchable list with filters for category, risk, and kind, plus inline Run.
- **Log**: every run as a row with the tool name, target, timestamp, status, duration, and findings, plus a **Detail** button. Long tool names scroll horizontally in the row and loop. Filters cover status and date. Arrow keys move through the list like a normal page, and clicking a History entry jumps straight to that run's log.
- **Log detail**: the full run with a millisecond event timeline, severity chips (low green, medium amber, high orange, critical red), and Download Markdown, Download HTML, Re-run, and Copy log actions. A Back button at the top left returns to the log list.
- **Help**: the built in help pages.
- **Settings**: version, workspace, update check toggle, Re-run doctor, and sidebar preference.
- **Stop GUI**: stops the server and returns you to the terminal.

### Sidebar and search

The sidebar collapses to an icon rail so the content gets more room; the preference is remembered. On narrow screens it becomes a slide in panel behind a hamburger button. **Ctrl+K** opens a global search palette, the same idea as the `/` palette in the CLI.

### PWA install

The GUI is installable as a Progressive Web App. In your phone or desktop browser, use **Add to Home screen** (Brave, Chrome) or **Install** (desktop Chrome, Edge). After that, launch it from the home screen icon like a real app: no browser top or bottom bars, and the layout follows the dynamic viewport height as the bars hide and show. The Dashboard shows a small install hint while you run the GUI in a browser.

### Mobile

The GUI is built for phones first and desktops second. Panels stack, stat cards wrap to two columns, touch targets are 38 to 44 pixels, and nothing overflows horizontally. Test it in Termux the same way: install the package, run `canta gui`, and open http://127.0.0.1:7331 in the phone browser.

## Module categories

186 modules live in the 22 categories below, including the `hello` sample module in Lab that demonstrates the module contract.

| Category | Modules | What is inside |
| --- | --- | --- |
| Network Discovery and Scanning | 12 | Port scanning, TLS checks, ARP, ping, packet crafting, and Nmap. Examples: `network/nmap`, `network/port-scanner`, `network/tshark`. |
| Recon and Attack Surface | 15 | Subdomains, DNS records, certificates, screenshots, and attack surface mapping. Examples: `recon/amass`, `recon/subfinder`, `recon/katana`. |
| OSINT | 7 | Username and email lookup, breach checks, Shodan, and username enumeration. Examples: `osint/sherlock`, `osint/maigret`, `osint/shodan`. |
| Web Application Security | 16 | Crawling, content discovery, header checks, and vulnerability scanning. Examples: `web/nuclei`, `web/gobuster`, `web/zap`. |
| API Security | 8 | GraphQL, SOAP, JWT, OpenAPI, and robots checks, plus Burp import. Examples: `api/graphql-checker`, `api/jwt-inspector`, `api/burp-import`. |
| Mobile Security | 7 | APK inspection, MobSF import, Frida, and Android tooling. Examples: `mobile/apktool`, `mobile/frida`, `mobile/mobsfscan`. |
| Wireless and Radio | 7 | WiFi scanning, handshake capture, Bettercap, and Kismet. Examples: `wireless/aircrack-ng`, `wireless/kismet`, `wireless/bettercap`. |
| Password and Credential Audit | 9 | Hash cracking, online brute force, wordlists, and credential checks. Examples: `password/hashcat`, `password/hydra`, `password/john`. |
| Internal Network and Directory Services | 8 | SMB, LDAP, BloodHound import, and internal enumeration. Examples: `internal/impacket`, `internal/enum4linux`, `internal/bloodhound-import`. |
| Cloud and Kubernetes | 10 | Kubernetes, Docker, and cloud misconfiguration checks. Examples: `cloud/checkov`, `cloud/kube-bench`, `cloud/scoutsuite`. |
| Container, IaC and DevSecOps | 10 | Container scanning, IaC checks, secret scanning, and SBOM. Examples: `devsecops/trivy`, `devsecops/gitleaks`, `devsecops/grype`. |
| Code Audit and Developer Tools | 10 | SAST, linting, secret scanning, and CodeQL import. Examples: `code-audit/semgrep`, `code-audit/bandit`, `code-audit/codeql-import`. |
| Digital Forensics | 11 | File carving, strings, hashes, disk images, and Autopsy import. Examples: `forensics/binwalk`, `forensics/foremost`, `forensics/autopsy-import`. |
| Incident Response and SOC Analyst | 10 | Log parsing, timelines, Sigma, Hayabusa, and Velociraptor import. Examples: `incident-response/hayabusa`, `incident-response/chainsaw`, `incident-response/sigma`. |
| Threat Intelligence | 5 | CISA KEV and EPSS, OTX, GreyNoise, and URLhaus lookups. Examples: `threat-intel/kev-lookup`, `threat-intel/otx`, `threat-intel/greynoise`. |
| Vulnerability Management | 5 | CVE lookup and Nessus, OpenVAS, and Qualys imports. Examples: `vuln-management/cve-lookup`, `vuln-management/nessus-import`, `vuln-management/qualys-import`. |
| Blue Team Hardening and Compliance | 6 | Hardening checks, compliance, antivirus, and log analysis. Examples: `blue-team/lynis`, `blue-team/openscap`, `blue-team/clamscan`. |
| Bug Bounty Workflow | 4 | CVSS calculator, scope checks, and URL gathering. Examples: `bug-bounty/cvss-calculator`, `bug-bounty/gau`, `bug-bounty/waybackurls`. |
| Reporting and Evidence | 7 | Markdown, HTML, DOCX, PDF, CSV, and SARIF exports. Examples: `reporting/markdown-report`, `reporting/pdf-export`, `reporting/sarif-export`. |
| Automation and Orchestration | 5 | Ansible, Terraform, Vagrant, and workflow planning. Examples: `automation/ansible`, `automation/terraform`, `automation/vagrant`. |
| Lab and Utility | 5 | Calculators, encoders, parsers, and wordlist tools for lab work. Examples: `lab/subnet-calculator`, `lab/base64-tool`, `lab/wordlist-generator`, `lab/hello`. |
| Exploitation, Validation and Post-Exploitation | 9 | Metasploit, BeEF, Sliver, Covenant, Mythic, and privilege escalation checks. Risk: high. Examples: `exploitation/metasploit`, `exploitation/sliver`, `exploitation/linpeas`. |

Browse the full list with `canta modules list` or `canta modules info <id>`.

## The module system

### Wrappers and native modules

- **Wrappers (127)** run a mature external tool and normalize its output into Cantarella events. The tool is declared in the module manifest, detected by `canta doctor`, and installed only when you ask for it with `canta install`. It is never bundled with the framework.
- **Native modules (59)** are written for Cantarella. They do the work themselves, usually by calling a local API or a small local implementation, and need no external binary.

### The contract

Every module is a folder with a `module.json` manifest and an entry file. The core starts the module as a child process, sends one JSON run request on stdin, and the module replies with JSON Lines events (`progress`, `result`, `finding`, `done`, `error`) on stdout. The full contract, including every manifest field and the run request shape, is in [docs/module-contract.md](docs/module-contract.md).

### Writing your own module

Create one from a template:

```bash
canta modules create recon/my-module --template typescript
canta modules create recon/my-module --template python
canta modules create recon/my-module --template go
```

Then follow [docs/writing-modules.md](docs/writing-modules.md). A minimal module reads one JSON object from stdin and writes JSON Lines events to stdout. That is the whole contract; the entry can be written in any language.

### Third party modules

Install a module from a folder or from npm:

```bash
canta modules install ./path/to/module
canta modules install npm:some-cantarella-module
```

Installed modules live under `.cantarella/modules/` and are recorded in `.cantarella/installed.json` with their source and a SHA-256 checksum. Verify them any time:

```bash
canta modules verify
canta modules verify recon/my-module
```

Modules are code. Only install modules you trust. See [docs/module-ecosystem.md](docs/module-ecosystem.md) and [docs/security-model.md](docs/security-model.md).

## Results and reporting

Every run saves its results under `.cantarella/runs/<run-id>/`:

- `results.json`: human readable structured results with stable field names, including every finding and its severity.
- `raw-output.txt`: the module's raw stdout and stderr, kept as evidence.
- `.cantarella/index.sqlite`: a SQLite index over all runs, so `canta history` stays fast.

Then build reports and compare runs:

```bash
canta history
canta report
canta report --format html
canta report --template pentest
canta correlate
canta diff <older-run> <newer-run>
```

`canta report` writes the report for the latest run. `canta correlate` merges run results into a target map. `canta diff` compares two runs and shows what changed between them. Report formats cover Markdown, HTML, CSV, DOCX, PDF, and SARIF.

## Security model

Read the full model in [docs/security-model.md](docs/security-model.md). The short version:

- Modules run as **local child processes**. A module gets one JSON request on stdin and answers with JSON Lines on stdout.
- **External tools are never bundled** with Cantarella. Install them with `canta install` when you want them, or through your system package manager, and update them with `canta update tools`. `canta doctor` reports whether they are present.
- The **GUI is local only**. It binds to `127.0.0.1`, rejects non-local Host headers, cross-origin requests, and non-JSON run requests, and only accepts connections from the same device. Do not expose or deploy it publicly.
- **No login, no accounts, no telemetry.** There is nothing to sign in to and nothing leaves your machine.
- **Risk labels are informative.** They tell you what a category or module can do. They do not add blocking steps.
- **Secret handling**: secret scanning modules report the detector, the file, and the line. They never store the raw secret value in results.
- **Only test what you are allowed to test.** Use Cantarella only on systems you own or are authorized to test. Keep run results and raw evidence private; they can contain sensitive target data.

## Documentation

| Document | What it covers |
| --- | --- |
| [docs/installation.md](docs/installation.md) | Installing from npm or from source, Linux notes |
| [docs/module-contract.md](docs/module-contract.md) | The module manifest, run request, and event format |
| [docs/writing-modules.md](docs/writing-modules.md) | Writing a module from scratch |
| [docs/module-ecosystem.md](docs/module-ecosystem.md) | Installing, verifying, and creating third party modules |
| [docs/security-model.md](docs/security-model.md) | How Cantarella runs modules and protects the GUI |
| [docs/releasing.md](docs/releasing.md) | How releases are cut (maintainers) |
| [Wiki](https://github.com/21xthSerenade/cantarella-framework/wiki) | Guides, FAQ, and worked examples |

## Contributing

Contributions are welcome. A good contribution is one module, one fix, or one doc improvement per pull request.

- New modules follow [docs/module-contract.md](docs/module-contract.md). Wrappers spawn the binary with array arguments (never shell strings), emit JSON Lines events, and return an error event with exit code 1 when the binary is missing or fails.
- Tests live in `tests/contract.test.mjs`. Every new module needs a contract test that runs it against a fake binary or a local stub, never against a real target.
- Run `npm test` before you open a pull request. All tests must pass.
- Releases follow [docs/releasing.md](docs/releasing.md): bump the version, update the changelog, commit, tag after the commit, and let GitHub Actions publish to npm.

## License

Apache 2.0. See [LICENSE](LICENSE).

## Author

Cantarella Framework is built by [21xthSerenade](https://github.com/21xthSerenade).
