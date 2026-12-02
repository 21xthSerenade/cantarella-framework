let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const password = String(request.target ?? "");
  const classes = {
    lowercase: /[a-z]/.test(password),
    uppercase: /[A-Z]/.test(password),
    digits: /\d/.test(password),
    symbols: /[^A-Za-z0-9]/.test(password),
  };
  const variety = Object.values(classes).filter(Boolean).length;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (password.length >= 16) score += 1;
  if (variety >= 3) score += 1;
  if (variety === 4 && password.length >= 12) score += 1;
  const labels = ["very weak", "weak", "fair", "good", "strong", "excellent"];
  emit({
    type: "result",
    summary: `Password strength: ${labels[score]} (${score}/5), length ${password.length}.`,
    data: { length: password.length, classes, score, label: labels[score] },
  });
  emit({ type: "done", summary: "Password strength check finished." });
});
