// spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable"

function encodeCanonical(value: unknown): string | undefined {
  if (Array.isArray(value)) return `[${Array.from(value, (item) => encodeCanonical(item) ?? "null").join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const entries: string[] = [];
    for (const [key, child] of Object.entries(value).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))) {
      const encoded = encodeCanonical(child);
      if (encoded !== undefined) entries.push(`${JSON.stringify(key)}:${encoded}`);
    }
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value);
}

/** @throws {never} */
export function canonicalJson(value: unknown): string {
  try {
    return encodeCanonical(value) ?? "undefined";
  } catch {
    return "undefined";
  }
}
