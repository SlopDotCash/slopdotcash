// spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable"

function encodeCanonical(value: unknown, ancestors: Set<object>): string | undefined {
  if (typeof value === "bigint") return `bigint(${value.toString()})`;
  if (typeof value === "number" && (!Number.isFinite(value) || Object.is(value, -0))) {
    return `number(${Object.is(value, -0) ? "-0" : String(value)})`;
  }
  if (value instanceof Date) return `date(${Number.isNaN(value.getTime()) ? "invalid" : value.toISOString()})`;
  if (value instanceof RegExp) return `regexp(${JSON.stringify(value.source)}/${value.flags})`;
  if (Array.isArray(value)) {
    if (ancestors.has(value)) return "circular";
    ancestors.add(value);
    const encoded = `[${Array.from(value, (item) => encodeCanonical(item, ancestors) ?? "null").join(",")}]`;
    ancestors.delete(value);
    return encoded;
  }
  if (value instanceof Map) {
    if (ancestors.has(value)) return "circular";
    ancestors.add(value);
    const entries = Array.from(value, ([key, child]) => `${encodeCanonical(key, ancestors) ?? "undefined"}:${encodeCanonical(child, ancestors) ?? "undefined"}`).sort();
    ancestors.delete(value);
    return `map({${entries.join(",")}})`;
  }
  if (value instanceof Set) {
    if (ancestors.has(value)) return "circular";
    ancestors.add(value);
    const entries = Array.from(value, (item) => encodeCanonical(item, ancestors) ?? "undefined").sort();
    ancestors.delete(value);
    return `set([${entries.join(",")}])`;
  }
  if (typeof value === "object" && value !== null) {
    if (ancestors.has(value)) return "circular";
    ancestors.add(value);
    const entries: string[] = [];
    for (const [key, child] of Object.entries(value).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))) {
      const encoded = encodeCanonical(child, ancestors);
      if (encoded !== undefined) entries.push(`${JSON.stringify(key)}:${encoded}`);
    }
    ancestors.delete(value);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value);
}

/** @throws {never} */
export function canonicalJson(value: unknown): string {
  return encodeCanonical(value, new Set()) ?? "undefined";
}
