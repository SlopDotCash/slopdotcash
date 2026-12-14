// spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable"

function encodeCanonical(value: unknown, seen: WeakSet<object> = new WeakSet()): string | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? (Object.is(value, -0) ? "-0" : JSON.stringify(value)) : undefined;
  if (Array.isArray(value) || (typeof value === "object" && value !== null)) {
    if (seen.has(value)) return undefined;
    seen.add(value);
    try {
      if (Array.isArray(value)) {
        const items = Array.from(value, (item) => encodeCanonical(item, seen));
        return items.every((item) => item !== undefined) ? `[${items.join(",")}]` : undefined;
      }
      const entries: string[] = [];
      for (const [key, child] of Object.entries(value).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))) {
        const encoded = encodeCanonical(child, seen);
        if (encoded !== undefined) entries.push(`${JSON.stringify(key)}:${encoded}`);
      }
      return `{${entries.join(",")}}`;
    } finally {
      seen.delete(value);
    }
  }
  return typeof value === "string" || typeof value === "boolean" || value === null ? JSON.stringify(value) : undefined;
}

/** @throws {never} */
export function canonicalJson(value: unknown): string {
  return encodeCanonical(value) ?? "undefined";
}
