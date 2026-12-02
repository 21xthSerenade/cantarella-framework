import { readFile } from "node:fs/promises";

const version = (process.argv[2] ?? "").replace(/^v/, "");
if (!version) {
  console.error("Usage: node scripts/release-notes.mjs <version>");
  process.exit(1);
}

const changelog = await readFile(new URL("../CHANGELOG.md", import.meta.url), "utf8");
const escaped = version.replaceAll(".", "\\.");
const match = changelog.match(new RegExp(`^## ${escaped}\\s*$([\\s\\S]*?)(?=^## |\\Z)`, "m"));
const changes = match?.[1]?.trim() || "- Maintenance release.";

console.log(`## What's changed in v${version}

${changes}

## Install or update

\`\`\`bash
npm install -g cantarella-framework@${version}
canta update core
\`\`\`
`);
