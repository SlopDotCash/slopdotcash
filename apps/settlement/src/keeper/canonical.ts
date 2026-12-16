// spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable"

function encodeCanonical(value: unknown, seen: Set<object> = new Set()): string | undefined {
  if (typeof value === "bigint") return undefined;
  if (Array.isArray(value) || (typeof value === "object" && value !== null)) {
    if (seen.has(value)) return undefined;
    seen.add(value);
    try {
      if (Array.isArray(value)) return `[${Array.from(value, (item) => encodeCanonical(item, seen) ?? "null").join(",")}]`;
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
  return JSON.stringify(value);
}

/** @throws {never} */
export function canonicalJson(value: unknown): string {
  return encodeCanonical(value) ?? "undefined";
}
