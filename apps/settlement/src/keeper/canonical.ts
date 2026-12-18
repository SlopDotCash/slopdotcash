// spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable"

function encodeCanonical(value: unknown, ancestors: ReadonlySet<object> = new Set()): string | undefined {
  if (typeof value === "bigint") return `${value}n`;
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  if (Object.is(value, -0)) return "-0";
  if (typeof value === "function") return `Function(${JSON.stringify(value.name)})`;
  if (typeof value === "symbol") return `Symbol(${JSON.stringify(value.description ?? "")})`;
  if (typeof value === "object" && value !== null) {
    if (ancestors.has(value)) return "[Circular]";
    const seen = new Set(ancestors).add(value);
    if (value instanceof Date) return `Date(${JSON.stringify(Number.isNaN(value.getTime()) ? "invalid" : value.toISOString())})`;
    if (value instanceof Map) return `Map(${encodeCanonical([...value], seen) ?? "[]"})`;
    if (value instanceof Set) return `Set(${encodeCanonical([...value], seen) ?? "[]"})`;
    if (value instanceof RegExp) return `RegExp(${JSON.stringify(value.source)},${JSON.stringify(value.flags)})`;
    if (Array.isArray(value)) return `[${Array.from(value, (item) => encodeCanonical(item, seen) ?? "null").join(",")}]`;
    const entries: string[] = [];
    for (const [key, child] of Object.entries(value).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))) {
      const encoded = encodeCanonical(child, seen);
      if (encoded !== undefined) entries.push(`${JSON.stringify(key)}:${encoded}`);
    }
    const body = `{${entries.join(",")}}`;
    const prototype: unknown = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null ? body : `${value.constructor?.name ?? "Object"}(${body})`;
  }
  return JSON.stringify(value);
}

/** @throws {never} */
export function canonicalJson(value: unknown): string {
  return encodeCanonical(value) ?? "undefined";
}
