// spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable"

function encodeCanonical(value: unknown, ancestors: ReadonlySet<object>): string | undefined {
  if (typeof value === "number" && !Number.isFinite(value)) return undefined;
  if (Array.isArray(value)) {
    if (ancestors.has(value)) return undefined;
    const nested = new Set(ancestors).add(value);
    return `[${Array.from(value, (item) => encodeCanonical(item, nested) ?? "null").join(",")}]`;
  }
  if (typeof value === "object" && value !== null) {
    if (ancestors.has(value)) return undefined;
    const nested = new Set(ancestors).add(value);
    const entries: string[] = [];
    for (const [key, child] of Object.entries(value).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))) {
      const encoded = encodeCanonical(child, nested);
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
