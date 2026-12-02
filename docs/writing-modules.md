# Writing Modules

A module is a folder under `modules/` with two files:

```text
modules/my-module/
  module.json
  index.mjs
```

`module.json` follows the [module contract](module-contract.md). The entry file can be written in any language as long as it reads one JSON run request from stdin and writes JSON Lines events to stdout. Native modules in this repository use Node.js; wrapper modules run an external tool, declare it in `external_tools`, and normalize its output.

Minimal entry:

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

Check your module with:

```bash
node packages/cli/dist/cli.js modules list
node packages/cli/dist/cli.js doctor
node packages/cli/dist/cli.js run <module-id> --target <target>
```
