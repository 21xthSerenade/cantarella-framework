let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const result = generate(request);
    emit({ type: "result", summary: result.summary, data: result.data });
    emit({ type: "done", summary: `Wordlist generation finished: ${result.data.count} words.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

const LEET = { a: "4", e: "3", i: "1", o: "0", s: "5", t: "7", A: "4", E: "3", I: "1", O: "0", S: "5", T: "7" };

function capitalize(word) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function leet(word) {
  return word.split("").map((char) => LEET[char] ?? char).join("");
}

function generate(request) {
  const target = String(request.target ?? "");
  const bases = target.split(",").map((word) => word.trim()).filter(Boolean);
  if (!bases.length) throw new Error("Invalid input: expected one or more base words, for example test or hunter,admin.");
  const years = String(request.options?.years ?? "2024,2025,2026").split(",").map((year) => year.trim()).filter(Boolean);
  const max = Number(request.options?.max ?? 500);
  if (!Number.isFinite(max) || max < 1) throw new Error("Invalid input: max must be a positive number.");
  const words = new Set();
  for (const base of bases) {
    const capped = capitalize(base);
    const variants = [base, capped, leet(base), `${base}123`, `${base}!`, `${capped}!`];
    for (const year of years) {
      variants.push(`${base}${year}`, `${capped}${year}`);
    }
    for (const variant of variants) {
      if (words.size >= max) break;
      words.add(variant);
    }
    if (words.size >= max) break;
  }
  const list = [...words];
  return {
    summary: `Generated ${list.length} wordlist entries from ${bases.length} base words.`,
    data: { base_words: bases, years, count: list.length, words: list },
  };
}
