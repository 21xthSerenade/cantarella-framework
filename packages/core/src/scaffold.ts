import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export type TemplateName = "typescript" | "python" | "go";

const ENTRIES: Record<TemplateName, { file: string; content: string }> = {
  typescript: {
    file: "index.mjs",
    content: `let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(JSON.stringify(event) + "\\n");
  emit({ type: "result", summary: "Checked " + request.target + ".", data: {} });
  emit({ type: "done", summary: "Finished." });
});
`,
  },
  python: {
    file: "index.py",
    content: `import json
import sys

request = json.loads(sys.stdin.read() or "{}")

def emit(event):
    print(json.dumps(event), flush=True)

emit({"type": "result", "summary": f"Checked {request.get('target', '')}.", "data": {}})
emit({"type": "done", "summary": "Finished."})
`,
  },
  go: {
    file: "main.go",
    content: `package main

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
)

func emit(event map[string]any) {
	data, _ := json.Marshal(event)
	fmt.Println(string(data))
}

func main() {
	raw, _ := io.ReadAll(os.Stdin)
	var request map[string]any
	_ = json.Unmarshal(raw, &request)
	emit(map[string]any{"type": "result", "summary": fmt.Sprintf("Checked %v.", request["target"]), "data": map[string]any{}})
	emit(map[string]any{"type": "done", "summary": "Finished."})
}
`,
  },
};

export async function createModuleTemplate(
  root: string,
  id: string,
  template: TemplateName,
): Promise<string> {
  if (!/^[a-z0-9][a-z0-9/_-]*$/.test(id)) throw new Error(`Invalid module id: ${id}`);
  const entry = ENTRIES[template];
  if (!entry) throw new Error(`Unknown template: ${template}`);
  const folder = id.replaceAll("/", "-");
  const directory = path.join(root, "modules", folder);
  await mkdir(directory, { recursive: true });
  const name = id
    .split("/")
    .pop()!
    .replaceAll("-", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  const manifest = {
    schema_version: 1,
    id,
    name,
    version: "0.1.0",
    category: id.includes("/") ? id.split("/")[0] : "lab",
    kind: "native",
    risk: "low",
    description: `${name} module.`,
    entry: entry.file,
    core_api: "^0.1.0",
    maintenance: "active",
    options: [],
  };
  await writeFile(path.join(directory, "module.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  await writeFile(path.join(directory, entry.file), entry.content, "utf8");
  return directory;
}
