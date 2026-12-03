# Changelog

## 1.23.3

- Fix the command palette color leak: a long module description truncated to the popup width could be cut inside its dim span before the closing reset, so the dim style leaked into every following row and the module labels all turned gray after scrolling past the categories. Every palette box line now ends with an explicit reset, so no style can leak into the next line. The selected row keeps its teal background and the risk hints keep their cyan color by design. Covered by a regression test that renders the palette box at narrow and wide widths and checks that every line ends in the default style and every plain entry label renders in the default color at several scroll depths. No new modules.

## 1.23.2

- Fix the command palette scroll bug: the `/` palette always rendered from the first entry, so once the selection moved past the tenth entry the highlight vanished and the list looked frozen. The palette now windows its list around the selection, like the main menu, with a more above indicator when entries are hidden above the window. Covered by a regression test that checks the selected entry stays visible at several depths in the list. No new modules.

## 1.23.1

- Fix the Go install bug in the tool install manager: Go module paths in the manifests already ended in `@latest` while the install and update builders appended `@latest` themselves, so a Go install would run `go install <module>@latest@latest` and fail. All 58 Go module fields across 19 manifests now store the bare module path, and the builders strip a trailing `@latest` defensively so third party modules with the same mistake still build a correct command. The fix is covered by regression tests, including a check that no repo module field ends in `@latest` and a check that the real nuclei recipe on Termux builds a single `@latest` command. Also updated the README security model and module system lines that still said external tools are never installed or updated by the framework, and the wiki Home version note plus a new install section in the CLI Guide. No new modules.

## 1.23.0

- New tool install manager: `canta install` (alias `canta pkg`) and a new Install tools item in the main menu install the external tools the wrapper modules need, from one engine. The picker lists all 126 distinct tools with a live ready status and the exact install source for each one, for example nuclei from Go and nmap from brew. Every tool recipe lives in the module manifests as a structured install object with explicit per platform sources (apt, brew, pkg, go, pipx, gem, npm, cargo, GitHub releases, or manual) and a warning where one applies, and every installable tool across the built in modules and any third party modules appears in the picker. The exact commands are shown and confirmed before anything runs, privileged steps are never run silently, installs skip on failure and continue with the rest, then doctor rechecks and refreshes the header. Installed tools are recorded in the workspace, and GitHub release binaries are verified against their published checksums. `canta update tools` is now real: it updates the tools installed by canta through their recorded source, with an all flag for every detected tool that has a recipe. Windows installs inside WSL only, with guidance to set up WSL first when it is missing. The main menu now has 28 items. No new modules.

## 1.22.2

- Two fixes from phone testing of the GUI. The CLI GUI screen no longer starts the server when it opens: it now honestly shows Status: stopped until Open in browser or Open in PWA is picked, and the status flips live to stopped when the GUI is stopped from the web page, without waiting for a keypress. The browser 403 is fixed too: the GUI server now treats the socket peer address as the real proof of locality, so a loopback request is accepted whatever fetch site value the phone browser sends, while a non-local Origin is still rejected and every rejected request is logged with its reason, host, origin, fetch site and remote address for diagnosis. No new modules.

## 1.22.1

- Mobile GUI polish from phone testing: the layout now uses dynamic viewport height so the phone browser top and bottom bars no longer cover the GUI, and the GUI ships a PWA manifest with a standalone display and an icon, so it can be added to the home screen and opened like an app. When running in a browser, the Dashboard shows a dismissible hint about adding it to the home screen. On narrow screens each category is now an accordion: tap a category to expand its modules inline, tap again to collapse, with only the selected category expanded by default. The CLI GUI launch is fixed too: opening the GUI from the menu or the prompt now shows a GUI info screen that keeps the banner, info block and bottom bar while the menu text is replaced by the URL, port, status and a choice of Open in browser or Open in PWA. Ctrl+C while the GUI runs now stops only the GUI and returns to the main menu, and the GUI URL line is wrapped to the terminal width so it never breaks through a divider. The direct command opens the browser by default, with a new app mode option for a standalone window. No new modules.

## 1.22.0

- Full GUI redesign: a slim collapsible sidebar with Dashboard, Categories, All Modules, Log, Help, Settings and Stop GUI, a top bar with Ctrl K search palette, version badge, update status pill and a live clock with date, and a mobile friendly responsive layout. The Dashboard has modest stat cards counted live, a 7-day usage chart with the most used modules, a Quick Run box, a Run output panel that is never cleared when switching menus and only cleared right before a new run starts, and History. Categories shows three panels side by side with the category list, the modules in the selected category, and the external tools those modules use with ready or not found status. All Modules adds search and filters by risk, kind and category. The Log lists every run with filters, search, arrow key navigation, and long tool names that scroll in a loop while short names stay still. The Log detail has a Back to Logs button, severity colored labels at the bottom right, Download Markdown and HTML, Re-run and Copy log, and the complete event timeline with millisecond timestamps. Events now carry timestamps and runs record their start time, backed by new run list and run detail endpoints. No new modules.

## 1.21.2

- CLI fixes from Termux testing: the postinstall script is gone, first run setup now happens inside the CLI with a Node 22 check and workspace creation, so a global install shows no install scripts warning. The compact banner is redrawn in solid strokes for narrow terminals, resize redraws fully clear the screen and debounce rapid resizes, the canta prompt is now a real command line with help, doctor, modules list, run, update core, gui and exit, slash opens a command palette with all 22 categories, all 186 modules and the commands with live filtering, doctor tool detection runs in the background on startup and fills in the External tools line, the main menu gains a GUI item, and exiting or changing menus clears the terminal including the scrollback buffer. No new modules.

## 1.21.1

- Main menu now lists all 22 categories with an adaptive layout: two columns with four arrow grid navigation on wide and tall terminals, and a single scrollable column with a more below indicator on narrow or short terminals. The layout follows terminal resizes live and keeps the selected item.

## 1.21.0

- CLI redesign: Miku teal banner and info block on the main menu only, with a staggered Cantarella Framework banner that follows the terminal width, arrow key navigation, Help, Update, Settings and Exit items, Back only submenus, a centered GoodBye exit screen, cached banner and info with background update checks, and a postinstall step that prepares the default workspace. No new modules.

## 1.20.0

- New modules: Foremost file carving, Sigma rule conversion, Hayabusa timeline building, Chainsaw threat hunting, Velociraptor export import, Qualys report import, OpenSCAP compliance evaluation, ausearch audit log search, DOCX export, PDF export, BeEF version check, Sliver version check, Covenant version check, and Mythic status check. All tools named in the concept map are now covered.

## 1.19.0

- New modules: Recon-ng module search, MobSF report import, BloodHound export import, ScoutSuite AWS auditing, CloudSploit cloud checks, kube-hunter Kubernetes hunting, Grype vulnerability scanning, Syft package inventory, tfsec Terraform checks, TruffleHog secret scanning, CodeQL SARIF import, ESLint code linting, ripgrep code search, and Autopsy report import.

## 1.18.0

- New modules: tshark packet reading, SpiderFoot OSINT scanning, OWASP ZAP quick scanning, testssl.sh TLS auditing, Kiterunner API route discovery, Burp Suite issue import, aapt APK metadata, frida-ps device process listing, Bettercap network probing, Kismet device extraction, CUPP targeted wordlists, Impacket GetNPUsers AS-REP requests, ldapdomaindump domain user dumping, and bulk_extractor email and URL carving.

## 1.17.0

- New modules: RustScan fast port scanning, fping live host discovery, hping3 TCP probing, dnsx DNS resolution, Katana web crawling, gowitness website screenshots, Maigret username search, Holehe email footprint, Arjun parameter discovery, and ParamSpider parameter mining.

## 1.16.0

- New modules: ansible-lint playbook linting, Vagrant machine status, searchsploit Exploit-DB search, linpeas privilege escalation enumeration, smbclient share listing, enum4linux user and group enumeration, HTML report export, SARIF export, hcxdumptool handshake capture, and wifite wireless attacks.

## 1.15.0

- New modules: RouterSploit router exploits, WebSocket upgrade checks, dnsrecon DNS enumeration, ShellCheck script linting, Docker Bench security checks, detect-secrets secret scanning, file type identification, sysdig event capture, crunch wordlist generation, and snmpwalk SNMP enumeration.

## 1.14.0

- New modules: SOAP endpoint checks, Sublist3r subdomain enumeration, gosec Go audits, Terrascan IaC scans, Hadolint Dockerfile linting, pdf-parser PDF analysis, rkhunter rootkit checks, Medusa credential testing, onesixtyone SNMP scans, and GreyNoise IP lookups.

## 1.13.0

- New modules: XSStrike XSS scans, GraphQL introspection checks, crt.sh subdomain lookups, Brakeman Rails audits, kubectl pod listings, Snyk dependency tests, YARA rule scans, chkrootkit rootkit checks, CeWL wordlist building, and arp-scan host discovery.

## 1.12.0

- New modules: ldapsearch LDAP rootDSE queries, Terraform plan summaries, Reaver WPS attacks, MobSFScan mobile code scans, osquery SQL queries, robots.txt checks, Shodan host lookups, URLhaus blocklist checks, OpenVAS import, and CSV export of run results.

## 1.11.0

- New modules: Gobuster path brute forcing, Assetfinder subdomain enumeration, ssh-audit server audits, kube-bench Kubernetes benchmarks, Flawfinder C/C++ audits, AlienVault OTX threat lookups, URL parsing, gau archived URL listing, Sleuth Kit fls disk listings, and access log parsing.

## 1.10.0

- New modules: wafw00f WAF detection, Subfinder subdomain enumeration, Hashcat hash cracking, ClamAV malware scans, printable strings extraction, base64/hex/URL conversion, Gitleaks secret scanning, Nessus import, Apktool APK decoding, and waybackurls archived URL listing.

## 1.9.0

- New modules: WPScan WordPress scans, Amass subdomain enumeration, Hydra credential testing, Binwalk firmware analysis, theHarvester OSINT gathering, Masscan fast port scans, Bandit Python audits, John the Ripper hash cracking, dirsearch path brute forcing, and Checkov infrastructure-as-code scans.

## 1.8.0

- New modules: Ansible playbook runs, Trivy filesystem scans, Markdown report building, and OWASP Dependency-Check scans.

## 1.7.0

- New modules: JADX APK decompilation, Metasploit module search, Volatility 3 memory analysis, and wordlist generation.

## 1.6.0

- New modules: Aircrack-ng handshake cracking, NetExec internal enumeration, Prowler cloud audit, and IPv4 subnet calculator.

## 1.5.0

- New modules: Lynis system audit, Semgrep static analysis, ExifTool metadata reader, and CVSS 3.1 base score calculator.

## 1.4.0

- New modules: Nuclei template scanning, Sherlock username search, httpx live host probing, and CISA KEV and EPSS vulnerability lookup.

## 1.3.0

- New wrapper modules: ffuf content discovery, Nikto web scan, WhatWeb fingerprinting, and sqlmap in batch mode.

## 1.2.0

- New native modules: CORS checker, JWT inspector, password strength estimator, and RDAP domain lookup.

## 1.1.0

- New modules: evidence indexer, workflow plan validator, Exploit-DB reference search through searchsploit, and cookie security checker.

## 1.0.0

- First stable release: CLI and local GUI sharing one engine, 22 modules across the framework categories, module installation and templates, correlation, reports, and self-update through npm.
- New modules: APK info, Wi-Fi scan through nmcli, service banner grabber, and CVE lookup through NVD.

## 0.10.0

- New native modules: package audit, bug bounty scope checker, incident timeline builder, and cloud config checker.
- Release notes can now be generated from this changelog with `npm run release:notes -- <version>`.

## 0.9.0

- New native modules: TLS certificate checker, secret scanner, OpenAPI checker, and file hash.

## 0.8.0

- New native modules: HTTP security headers, DNS records, hash identifier, and username checker.

## 0.7.0

- Self-update: `canta update core` checks npm and installs the latest release; the GUI banner reports real update status. GitHub Actions workflow publishes tagged releases to npm.

## 0.6.0

- Public-release preparation: npm package metadata, install and security documentation, changelog, and a workspace that defaults to the current directory for global installs.

## 0.5.0

- Phase 4: result correlation with a target map, run diffs, log analyzer and IOC extractor modules, and report templates.

## 0.4.0

- Phase 3: third-party module installation from folders and npm, SHA-256 checksums, and TypeScript/Python/Go module templates.

## 0.3.0

- Phase 2: local web GUI sharing the CLI engine.

## 0.2.0

- Phase 1: CLI MVP with history, reports, SQLite index, native port scanner, native subdomain finder, and Nmap wrapper.

## 0.1.0

- Phase 0: monorepo scaffold, module contract, hello module, and interactive CLI.
