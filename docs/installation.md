# Installation

Cantarella requires Node.js 22 or newer.

## From npm

```bash
npm install -g cantarella-framework
canta doctor
canta
```

## From source

```bash
git clone https://github.com/21xthSerenade/cantarella-framework.git
cd cantarella-framework
npm install
npm run build
node packages/cli/dist/cli.js doctor
```

## Linux notes

- Debian, Ubuntu, Kali, and Parrot: install Node.js from your distribution or NodeSource, then use the npm or source route above. External tools such as Nmap come from your system package manager; `canta doctor` reports what is missing.
- Arch and BlackArch: install `nodejs` and `npm` with pacman, then use the same routes. External tools are detected from your PATH.

Run results are stored under `.cantarella/` in the current directory, or in `CANTA_HOME` when that environment variable is set.
