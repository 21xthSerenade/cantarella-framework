let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  check(String(request.target ?? ""), emit).catch((error) => {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  });
});

async function check(target, emit) {
  const envelope = '<?xml version="1.0"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><Probe/></soap:Body></soap:Envelope>';
  let response;
  try {
    response = await fetch(target, {
      method: "POST",
      headers: { "content-type": "text/xml", SOAPAction: '""' },
      body: envelope,
    });
  } catch (error) {
    throw new Error(`SOAP check failed: cannot reach ${target}: ${error.message}`);
  }
  const text = await response.text();
  const isSoap = /soap:Envelope/i.test(text) || /<Envelope/i.test(text);
  const isFault = /<soap:Fault/i.test(text) || /<Fault/i.test(text);
  emit({
    type: "result",
    summary: isFault ? `${target} answered with a SOAP fault.` : isSoap ? `${target} answered with a SOAP envelope.` : `${target} did not answer with SOAP.`,
    data: { target, soap: isSoap, fault: isFault, status: response.status },
  });
  emit({ type: "done", summary: isFault ? "SOAP check finished: fault." : isSoap ? "SOAP check finished: envelope." : "SOAP check finished: no SOAP." });
}
