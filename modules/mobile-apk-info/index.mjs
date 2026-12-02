import { readFile, stat } from "node:fs/promises";

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const [data, info] = await Promise.all([readFile(request.target), stat(request.target)]);
    const entries = [];
    for (let offset = 0; offset + 30 <= data.length; offset += 1) {
      if (data.readUInt32LE(offset) !== 0x04034b50) continue;
      const nameLength = data.readUInt16LE(offset + 26);
      const extraLength = data.readUInt16LE(offset + 28);
      const name = data.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
      if (name) entries.push(name);
      offset += 29 + nameLength + extraLength;
    }
    const unique = [...new Set(entries)];
    const dex = unique.filter((name) => /^classes\d*\.dex$/.test(name));
    const nativeLibraries = unique.filter((name) => name.startsWith("lib/") && name.endsWith(".so"));
    const signingFiles = unique.filter((name) => /^META-INF\/.*\.(RSA|DSA|EC|SF)$/i.test(name));
    emit({
      type: "result",
      summary: `${request.target}: ${unique.length} entries, ${dex.length} DEX files, ${nativeLibraries.length} native libraries.`,
      data: {
        file: request.target,
        size_bytes: info.size,
        entries: unique.length,
        has_manifest: unique.includes("AndroidManifest.xml"),
        dex_files: dex,
        native_libraries: nativeLibraries.slice(0, 100),
        signing_files: signingFiles,
      },
    });
    emit({ type: "done", summary: "APK inspection finished." });
  } catch (error) {
    emit({ type: "error", message: `APK inspection failed: ${error.message}` });
    process.exitCode = 1;
  }
});
