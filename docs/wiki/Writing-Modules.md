# Writing Modules

A module is a folder with two files: a `module.json` manifest and an entry file. That is the whole contract. The entry can be written in any language, as long as it reads one JSON run request from stdin and writes JSON Lines events to stdout.

## The contract

The core starts the module as a child process and sends one JSON object on stdin:

```json
{
  "schema_version": 1,
  "run_id": "2026-12-02T12-33-03-000Z-abc123",
  "module_id": "hello",
  "target": "example.com",
  "options": {},
  "workspace": "/path/to/.cantarella"
}
```

The module writes JSON Lines on stdout, one event per line:

```json
{"type":"progress","message":"Working.","percent":50}
{"type":"result","summary":"Hello, example.com.","data":{"target":"example.com"}}
{"type":"done","summary":"Finished."}
```

Event types: `progress`, `result`, `finding`, `done`, and `error`. The `finding` event carries a severity (`info`, `low`, `medium`, `high`, `critical`) and is what shows up in reports. The full contract, including every manifest field, is in [docs/module-contract.md](../docs/module-contract.md).

## The manifest

```json
{
  "schema_version": 1,
  "id": "recon/my-module",
  "name": "My Module",
  "version": "0.1.0",
  "category": "recon",
  "kind": "native",
  "risk": "low",
  "description": "What the module does, in one sentence.",
  "entry": "index.mjs",
  "core_api": "^0.1.0",
  "maintenance": "active",
  "options": []
}
```

Required fields: `schema_version`, `id`, `name`, `version`, `category`, `kind`, `risk`, `description`, `entry`, and `core_api`.

- `id` is `category/name`, all lowercase, words separated by hyphens.
- `category` must be one of the 22 categories. See [Modules](Modules.md) for the list.
- `kind` is `native` for modules written for Cantarella, or `wrapper` for modules that run an external tool and normalize its output.
- `risk` is one of `info`, `low`, `medium`, `high`, or `critical`. Be honest. A module that only reads data is `info` or `low`. A module that sends packets or credentials is higher.
- `core_api` is the core API version the module targets, currently `^0.1.0`.
- `maintenance` is `active`, `deprecated`, or `unmaintained`.
- Wrapper modules declare their external tools in `external_tools` so `canta doctor` can detect them.

## Start from a template

```bash
canta modules create recon/my-module --template typescript
canta modules create recon/my-module --template python
canta modules create recon/my-module --template go
```

Templates are created under `modules/` and run through the same JSON contract. Python entries run with `python3`, Go entries with `go run`, and JavaScript or TypeScript entries with Node.js.

## A minimal native module

`modules/my-module/module.json`:

```json
{
  "schema_version": 1,
  "id": "lab/my-module",
  "name": "My Module",
  "version": "0.1.0",
  "category": "lab",
  "kind": "native",
  "risk": "info",
  "description": "Example module that proves the manifest and JSON contract.",
  "entry": "index.mjs",
  "core_api": "^0.1.0",
  "maintenance": "active",
  "options": []
}
```

`modules/my-module/index.mjs`:

```js
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  emit({ type: "result", summary: `Checked ${request.target}.`, data: {} });
  emit({ type: "done", summary: "Finished." });
});
```

## A wrapper module

A wrapper spawns the external binary with array arguments (never shell strings), reads its output, normalizes the useful parts into `result` and `finding` events, and emits an `error` event with exit code 1 when the binary is missing or fails. Declare the binary in `external_tools` so doctor can detect it:

```json
"external_tools": [
  { "command": "nmap", "version_args": ["--version"] }
]
```

Never store raw secret values in results. Secret scanning modules report the detector, the file, and the line only.

## Test your module

```bash
node packages/cli/dist/cli.js modules list
node packages/cli/dist/cli.js doctor
node packages/cli/dist/cli.js run <module-id> --target <target>
```

Contract tests live in `tests/contract.test.mjs`. Every module in this repo has a test that runs it against a fake binary on PATH or a local HTTP stub, never against a real target. Write the same kind of test for your module: a fake binary that prints canned output, or a local stub server for API modules. Run the full suite with `npm test`. All tests must pass.

## Share your module

- **In this repo**: open a pull request with the module folder and its contract test. One module per pull request.
- **As your own package**: publish it to npm. A module package is a folder containing `module.json` and its entry file. For npm packages, `module.json` may sit at the package root or in a `cantarella/` folder inside the package. Users install it with `canta modules install npm:your-package`.

See [docs/module-ecosystem.md](../docs/module-ecosystem.md) for install and verify details, and [docs/writing-modules.md](../docs/writing-modules.md) for the reference version of this page.
