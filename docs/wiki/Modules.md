# Modules

Cantarella ships 186 modules across 22 categories. Every module follows the same contract: a folder with a `module.json` manifest and an entry file. The core sends one JSON run request on stdin, and the module replies with JSON Lines events on stdout. The full contract is in [docs/module-contract.md](../docs/module-contract.md).

## Wrappers and native modules

- **Wrappers (127)** run a mature external tool and normalize its output into Cantarella events. The tool is declared in the module manifest, detected by `canta doctor`, and never installed, bundled, or updated by the framework. If the tool is missing, the module fails with a clear error telling you which binary to install.
- **Native modules (59)** are written for Cantarella. They do the work themselves, usually by calling a local API or a small local implementation, and need no external binary.

A module can also be an **import** module: it reads the output of an external tool you already ran (for example a Nessus or Burp export) and normalizes it into Cantarella results.

## Categories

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

## Finding a module

In the console, press `/` to open the command palette and type part of the name. In the GUI, use the **All Modules** page with its filters, or **Ctrl+K** to search. From the terminal:

```bash
canta modules list
canta modules info web/nuclei
canta modules info threat-intel/kev-lookup
```

`modules info` shows the description, the category, the kind, the risk, the version, and the declared external tools.

## Running a module

```bash
canta run recon/subdomain-finder --target example.com
canta run web/nuclei --target https://example.com
canta run network/nmap --target 127.0.0.1
canta run threat-intel/kev-lookup --target CVE-2021-44228
```

Some modules take extra options. `canta modules info <id>` shows them. In the GUI, the run box on the Categories page and the inline Run on the All Modules page do the same thing.

## Risk labels

Every module carries a risk label: `info`, `low`, `medium`, `high`, or `critical`. The label is informative. It tells you what a module can do before you run it, and it does not add blocking steps. The exploitation category is marked high risk as a whole. Wrappers for aggressive tools carry the risk of the tool they wrap.

## Third party modules

Install a module from a folder or from npm:

```bash
canta modules install ./path/to/module
canta modules install npm:some-cantarella-module
```

Installed modules live under `.cantarella/modules/` and are recorded in `.cantarella/installed.json` with their source and a SHA-256 checksum of the installed files. Verify them any time:

```bash
canta modules verify
canta modules verify recon/my-module
```

Verification recomputes the checksum and reports `OK` or `MISMATCH`. Modules are code: only install modules you trust. See [docs/module-ecosystem.md](../docs/module-ecosystem.md) and [docs/security-model.md](../docs/security-model.md).

## Results

Every run saves its results under `.cantarella/runs/<run-id>/`: `results.json` with the structured results and `raw-output.txt` with the raw output as evidence. The SQLite index at `.cantarella/index.sqlite` powers `canta history`. Build reports with `canta report`, merge results with `canta correlate`, and compare runs with `canta diff`.
