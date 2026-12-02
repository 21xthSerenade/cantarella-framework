let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  input += chunk;
});
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const target = request.target || "world";
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  emit({ type: "progress", message: "Hello module started.", percent: 50 });
  emit({
    type: "result",
    summary: `Hello, ${target}.`,
    data: { target, message: "The module contract works." },
  });
  emit({ type: "done", summary: `Hello module finished for ${target}.` });
});
