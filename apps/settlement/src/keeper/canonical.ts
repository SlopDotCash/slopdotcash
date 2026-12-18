// spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable"

function encodeCanonical(value: unknown, seen: ReadonlySet<object>): string | undefined {
  if (Array.isArray(value)) {
    if (seen.has(value)) return undefined;
    const next = new Set(seen).add(value);
    return `[${Array.from(value, (item) => encodeCanonical(item, next) ?? "null").join(",")}]`;
  }
  if (typeof value === "object" && value !== null) {
    if (seen.has(value)) return undefined;
    const next = new Set(seen).add(value);
    const entries: string[] = [];
    for (const [key, child] of Object.entries(value).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))) {
      const encoded = encodeCanonical(child, next);
      if (encoded !== undefined) entries.push(`${JSON.stringify(key)}:${encoded}`);
    }
    return `{${entries.join(",")}}`;
  }
  return typeof value === "bigint" ? undefined : JSON.stringify(value);
}

/** @throws {never} */
export function canonicalJson(value: unknown): string {
  return encodeCanonical(value, new Set()) ?? "undefined";
}
