let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const target = /^https?:\/\//.test(request.target) ? request.target : `https://${request.target}`;
  try {
    const response = await fetch(target, { redirect: "manual", signal: AbortSignal.timeout(8000) });
    const raw = response.headers.getSetCookie ? response.headers.getSetCookie() : [response.headers.get("set-cookie")].filter(Boolean);
    const cookies = raw.map((value) => {
      const [pair, ...attributes] = value.split(";").map((part) => part.trim());
      const flags = attributes.map((part) => part.split("=")[0].toLowerCase());
      return {
        name: pair.split("=")[0],
        secure: flags.includes("secure"),
        http_only: flags.includes("httponly"),
        same_site: attributes.find((part) => part.toLowerCase().startsWith("samesite="))?.split("=")[1] ?? null,
      };
    });
    const weak = cookies.filter((cookie) => !cookie.secure || !cookie.http_only || !cookie.same_site);
    if (weak.length) {
      emit({
        type: "finding",
        title: "Cookies missing security attributes",
        severity: "low",
        description: `${weak.length} cookies are missing Secure, HttpOnly, or SameSite attributes.`,
      });
    }
    emit({
      type: "result",
      summary: `${target} set ${cookies.length} cookies; ${weak.length} are missing security attributes.`,
      data: { url: target, status: response.status, cookies },
    });
    emit({ type: "done", summary: "Cookie check finished." });
  } catch (error) {
    emit({ type: "error", message: `Cookie check failed: ${error.message}` });
    process.exitCode = 1;
  }
});
