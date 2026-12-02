let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const username = encodeURIComponent(String(request.target ?? "").trim());
  if (!username) {
    emit({ type: "error", message: "A username is required." });
    process.exitCode = 1;
    return;
  }
  const sites = [
    ["GitHub", `https://github.com/${username}`],
    ["GitLab", `https://gitlab.com/${username}`],
    ["Reddit", `https://www.reddit.com/user/${username}`],
    ["HackerOne", `https://hackerone.com/${username}`],
    ["TryHackMe", `https://tryhackme.com/p/${username}`],
  ];
  const results = [];
  await Promise.all(
    sites.map(async ([site, url]) => {
      try {
        const response = await fetch(url, {
          method: "HEAD",
          redirect: "manual",
          signal: AbortSignal.timeout(8000),
        });
        results.push({ site, url, status: response.status, likely_exists: response.status === 200 });
      } catch (error) {
        results.push({ site, url, status: null, likely_exists: false, error: error.message });
      }
    }),
  );
  results.sort((a, b) => a.site.localeCompare(b.site));
  const found = results.filter((item) => item.likely_exists);
  emit({
    type: "result",
    summary: found.length
      ? `Username likely exists on: ${found.map((item) => item.site).join(", ")}.`
      : "Username was not found on the checked sites.",
    data: { username: decodeURIComponent(username), results },
  });
  emit({ type: "done", summary: "Username check finished." });
});
