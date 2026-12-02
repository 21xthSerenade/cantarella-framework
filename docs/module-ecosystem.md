# Module Ecosystem

Third-party modules use the same [module contract](module-contract.md) as built-in modules. A module package is a folder containing `module.json` and its entry file. For npm packages, `module.json` may sit at the package root or in a `cantarella/` folder inside the package.

## Install

```bash
canta modules install ./path/to/module
canta modules install npm:some-cantarella-module
```

Installed modules live under `.cantarella/modules/` and are recorded in `.cantarella/installed.json` with their source and a SHA-256 checksum of the installed files.

## Verify

```bash
canta modules verify
canta modules verify recon/my-module
```

Verification recomputes the checksum and reports `OK` or `MISMATCH`.

## Create from a template

```bash
canta modules create recon/my-module --template typescript
canta modules create recon/my-module --template python
canta modules create recon/my-module --template go
```

Templates are created under `modules/` and run through the same JSON contract. Python entries run with `python3`, Go entries with `go run`, and JavaScript/TypeScript entries with Node.js.
