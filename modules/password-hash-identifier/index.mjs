let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const hash = String(request.target ?? "").trim();
  const candidates = [];
  if (/^\$2[aby]\$\d{2}\$/.test(hash)) candidates.push("bcrypt");
  if (/^\$argon2/.test(hash)) candidates.push("Argon2");
  if (/^\$6\$/.test(hash)) candidates.push("SHA-512 crypt");
  if (/^\$5\$/.test(hash)) candidates.push("SHA-256 crypt");
  if (/^\$1\$/.test(hash)) candidates.push("MD5 crypt");
  if (/^[a-f0-9]+$/i.test(hash)) {
    const byLength = {
      32: ["MD5", "NTLM"],
      40: ["SHA-1"],
      56: ["SHA-224"],
      64: ["SHA-256"],
      96: ["SHA-384"],
      128: ["SHA-512"],
    };
    candidates.push(...(byLength[hash.length] ?? []));
  }
  emit({
    type: "result",
    summary: candidates.length
      ? `Likely hash type: ${candidates.join(" or ")}.`
      : "Hash type not recognized from format alone.",
    data: { length: hash.length, candidates },
  });
  emit({ type: "done", summary: "Hash identification finished." });
});
