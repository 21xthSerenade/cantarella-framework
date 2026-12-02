# Contributing

Thanks for helping improve Cantarella.

## Development

```bash
npm install
npm test
node packages/cli/dist/cli.js modules list
```

All user-facing text is in English: CLI, GUI, help, module descriptions, notifications, report templates, and public documentation.

## Modules

New modules follow the [module contract](docs/module-contract.md). Prefer structured output (JSON or XML) from wrapped tools, keep raw output as evidence, declare external tools in the manifest, and label risk honestly. Risk warnings are informative, not blocking.

## Pull requests

Keep changes focused, add or update tests, and describe the user-visible behavior change. Do not include credentials, private target data, or generated run results.
