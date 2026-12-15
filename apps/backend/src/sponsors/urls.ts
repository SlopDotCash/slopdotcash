// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"

const ipv4Pattern = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/u;
const nonPublicSuffixes = [".localhost", ".local", ".internal", ".home.arpa", ".onion", ".invalid"];

function nonPublicIpv4(first: number, second: number, third: number): boolean {
  return (
    first === 0 || first === 10 || first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 0 && (third === 0 || third === 2)) ||
    (first === 192 && second === 88 && third === 99) ||
    (first === 192 && second === 168) ||
    (first === 198 && second >= 18 && second <= 19) ||
    (first === 198 && second === 51 && third === 100) ||
    (first === 203 && second === 0 && third === 113) ||
    first >= 224
  );
}

function publicHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/gu, "").replace(/\.$/u, "").toLowerCase();
  if (host.includes(":")) {
    if (host === "::" || host === "::1") return false;
    const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/u.exec(host);
    if (mapped !== null) {
      const high = Number.parseInt(mapped[1] ?? "0", 16);
      const low = Number.parseInt(mapped[2] ?? "0", 16);
      return !nonPublicIpv4(high >> 8, high & 0xff, low >> 8);
    }
    const first = Number.parseInt(host.split(":")[0] ?? "", 16);
    return !(first >= 0xfe80 && first <= 0xfebf) && !(first >= 0xfc00 && first <= 0xfdff);
  }
  const ipv4 = ipv4Pattern.exec(host);
  if (ipv4 !== null) {
    const [first = 0, second = 0, third = 0] = ipv4.slice(1).map(Number);
    return !nonPublicIpv4(first, second, third);
  }
  if (!host.includes(".") || host.split(".").some((label) => label === "")) return false;
  return host !== "localhost" && !nonPublicSuffixes.some((suffix) => host.endsWith(suffix));
}

/** @throws {never} */
export function validHttpsUrl(raw: string): boolean {
  if (raw.length < 9 || raw.length > 500 || !/^https:\/\/[^/\\\s]/iu.test(raw)) return false;
  const parsed = URL.parse(raw);
  return (parsed !== null && parsed.protocol === "https:" && parsed.username === "" && parsed.password === "" && parsed.hash === "" && publicHost(parsed.hostname));
}
