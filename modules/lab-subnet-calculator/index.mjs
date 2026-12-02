let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const request = JSON.parse(input || "{}");
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const result = calculate(String(request.target ?? ""));
    emit({ type: "result", summary: result.summary, data: result.data });
    emit({ type: "done", summary: `Subnet calculation finished: ${result.data.cidr}.` });
  } catch (error) {
    emit({ type: "error", message: error.message });
    process.exitCode = 1;
  }
});

function parseIpv4(text) {
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  const octets = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const value = Number(part);
    if (value < 0 || value > 255) return null;
    octets.push(value);
  }
  return ((octets[0] * 256 ** 3 + octets[1] * 256 ** 2 + octets[2] * 256 + octets[3]) >>> 0);
}

function toDotted(value) {
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join(".");
}

function calculate(target) {
  const clean = target.trim();
  const [address, prefixText] = clean.split("/");
  const ip = parseIpv4(address ?? "");
  if (ip === null) throw new Error(`Invalid input: expected an IPv4 CIDR such as 192.168.1.0/24, got ${clean}.`);
  let prefix = 32;
  if (prefixText !== undefined) {
    if (!/^\d+$/.test(prefixText)) throw new Error(`Invalid input: bad prefix in ${clean}.`);
    prefix = Number(prefixText);
    if (prefix < 0 || prefix > 32) throw new Error(`Invalid input: prefix out of range in ${clean}.`);
  }
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const network = (ip & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  const total = 2 ** (32 - prefix);
  let usable;
  let firstHost;
  let lastHost;
  if (prefix === 32) {
    usable = 1;
    firstHost = network;
    lastHost = network;
  } else if (prefix === 31) {
    usable = 2;
    firstHost = network;
    lastHost = broadcast;
  } else {
    usable = total - 2;
    firstHost = (network + 1) >>> 0;
    lastHost = (broadcast - 1) >>> 0;
  }
  const cidr = `${toDotted(network)}/${prefix}`;
  return {
    summary: `${cidr}: network ${toDotted(network)}, broadcast ${toDotted(broadcast)}, ${usable} usable hosts.`,
    data: {
      input: clean,
      cidr,
      network: toDotted(network),
      broadcast: toDotted(broadcast),
      netmask: toDotted(mask),
      wildcard: toDotted(~mask >>> 0),
      first_host: toDotted(firstHost),
      last_host: toDotted(lastHost),
      total_hosts: total,
      usable_hosts: usable,
    },
  };
}
