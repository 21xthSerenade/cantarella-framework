# Module Contract

Every module lives in its own folder with a `module.json` manifest and an entry file.

## Manifest

```json
{
  "schema_version": 1,
  "id": "hello",
  "name": "Hello Module",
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

Required fields: `schema_version`, `id`, `name`, `version`, `category`, `kind`, `risk`, `description`, `entry`, and `core_api`.

- `kind` is `native` for modules written for Cantarella, or `wrapper` for modules that run an external tool and normalize its output.
- `risk` is one of `info`, `low`, `medium`, `high`, or `critical`. Risk labels are informative in the CLI and GUI.
- Wrapper modules declare their external tools in `external_tools` so `canta doctor` can detect them. External tools are updated by the user or the system package manager, never by Cantarella.

## Run request

The core starts the module as a separate process and sends one JSON object on stdin:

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

## Module events

The module writes JSON Lines on stdout, one event per line:

```json
{"type":"progress","message":"Working.","percent":50}
{"type":"result","summary":"Hello, example.com.","data":{"target":"example.com"}}
{"type":"done","summary":"Finished."}
```

Event types: `progress`, `result`, `finding`, `done`, and `error`.

## Results

The core saves each run under `.cantarella/runs/<run-id>/`:

- `results.json` — human-readable structured results with stable field names.
- `raw-output.txt` — the module's raw stdout and stderr, kept as evidence.

Later phases add a SQLite index over the same results, plus export to JSON, CSV, Markdown, HTML, DOCX, PDF, and SARIF from one report model.
