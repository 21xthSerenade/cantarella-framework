let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const result = calculate(String(request.target ?? ""));
    emit({ type: "result", summary: result.summary, data: result.data });
    emit({ type: "done", summary: `CVSS calculation finished: ${result.data.base_score} ${result.data.severity}.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

const AV = { N: 0.85, A: 0.62, L: 0.55, P: 0.2 };
const AC = { L: 0.77, H: 0.44 };
const PR_UNCHANGED = { N: 0.85, L: 0.62, H: 0.27 };
const PR_CHANGED = { N: 0.85, L: 0.68, H: 0.5 };
const UI = { N: 0.85, R: 0.62 };
const CIA = { N: 0, L: 0.22, H: 0.56 };

// Roundup as defined in the CVSS v3.1 specification: the smallest number,
// specified to one decimal place, that is equal to or higher than the input.
// The input is first rounded to five decimals so floating point noise
// cannot push an exact tenth over the edge.
function roundUp(value) {
  const scaled = Math.round(value * 100000);
  if (scaled % 10000 === 0) return scaled / 100000;
  const floored = Math.floor(scaled / 10000) * 10000;
  return (floored + 10000) / 100000;
}

function severityOf(score) {
  if (score === 0) return "None";
  if (score < 4.0) return "Low";
  if (score < 7.0) return "Medium";
  if (score < 9.0) return "High";
  return "Critical";
}

function calculate(vector) {
  const clean = vector.trim().replace(/^CVSS:3\.1\//i, "");
  const metrics = {};
  for (const part of clean.split("/")) {
    const [key, value] = part.split(":");
    if (key && value) metrics[key] = value;
  }
  const required = ["AV", "AC", "PR", "UI", "S", "C", "I", "A"];
  for (const key of required) {
    if (!metrics[key]) throw new Error(`Invalid CVSS vector: missing ${key}. Expected a CVSS:3.1 vector such as CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H.`);
  }
  const scopeChanged = metrics.S === "C";
  if (metrics.S !== "U" && !scopeChanged) throw new Error(`Invalid CVSS vector: unknown scope ${metrics.S}.`);
  const lookup = (table, value, name) => {
    if (!(value in table)) throw new Error(`Invalid CVSS vector: unknown ${name} value ${value}.`);
    return table[value];
  };
  const av = lookup(AV, metrics.AV, "AV");
  const ac = lookup(AC, metrics.AC, "AC");
  const pr = lookup(scopeChanged ? PR_CHANGED : PR_UNCHANGED, metrics.PR, "PR");
  const ui = lookup(UI, metrics.UI, "UI");
  const c = lookup(CIA, metrics.C, "C");
  const i = lookup(CIA, metrics.I, "I");
  const a = lookup(CIA, metrics.A, "A");

  const iss = 1 - (1 - c) * (1 - i) * (1 - a);
  let impact;
  if (!scopeChanged) {
    impact = 6.42 * iss;
  } else {
    impact = 7.52 * (iss - 0.029) - 3.25 * Math.pow(iss * 0.9731 - 0.02, 13);
  }
  let baseScore = 0;
  if (impact > 0) {
    const exploitability = 8.22 * av * ac * pr * ui;
    baseScore = scopeChanged
      ? roundUp(Math.min(1.08 * (impact + exploitability), 10))
      : roundUp(Math.min(impact + exploitability, 10));
  }
  const severity = severityOf(baseScore);
  return {
    summary: `CVSS:3.1 base score ${baseScore.toFixed(1)} ${severity} for ${vector.trim()}.`,
    data: {
      vector: vector.trim(),
      base_score: baseScore,
      severity,
      scope_changed: scopeChanged,
      impact: Math.round(impact * 10000) / 10000,
    },
  };
}
