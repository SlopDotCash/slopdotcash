// spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable"

function encodeCanonical(value: unknown, seen: Set<object>): string | undefined {
  if (typeof value === "bigint") return `${value}n`;
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  if (Object.is(value, -0)) return "-0";
  if (typeof value === "function" || typeof value === "symbol") return typeof value;
  if (value instanceof Date) return `Date(${Number.isNaN(value.getTime()) ? "invalid" : value.toISOString()})`;
  if (typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Map) && !(value instanceof Set)) {
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      if (seen.has(value)) return "Circular";
      seen.add(value);
      try {
        const name = value.constructor?.name ?? "Object";
        const payload =
          value instanceof RegExp
            ? JSON.stringify(`${value.source}/${value.flags}`)
            : value instanceof Error
              ? JSON.stringify(`${value.name}:${value.message}`)
              : value instanceof Symbol
                ? JSON.stringify(value.description ?? "")
                : value instanceof Number || value instanceof String || value instanceof Boolean || value instanceof BigInt
                  ? (encodeCanonical(value.valueOf(), seen) ?? "undefined")
                  : ArrayBuffer.isView(value)
                    ? `[${[...new Uint8Array(value.buffer, value.byteOffset, value.byteLength)].join(",")}]`
                    : value instanceof ArrayBuffer
                      ? `[${[...new Uint8Array(value)].join(",")}]`
                      : "";
        const entries: string[] = [];
        for (const [key, child] of Object.entries(value).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))) {
          const encoded = encodeCanonical(child, seen);
          if (encoded !== undefined) entries.push(`${JSON.stringify(key)}:${encoded}`);
        }
        return `${name}(${payload}${payload !== "" && entries.length > 0 ? "," : ""}{${entries.join(",")}})`;
      } finally {
        seen.delete(value);
      }
    }
  }
  if (Array.isArray(value) || value instanceof Map || value instanceof Set || (typeof value === "object" && value !== null)) {
    if (seen.has(value)) return "Circular";
    seen.add(value);
    try {
      if (Array.isArray(value)) return `[${Array.from(value, (item) => encodeCanonical(item, seen) ?? "null").join(",")}]`;
      if (value instanceof Map) return `Map([${[...value].map(([key, entry]) => `[${encodeCanonical(key, seen) ?? "undefined"},${encodeCanonical(entry, seen) ?? "undefined"}]`).join(",")}])`;
      if (value instanceof Set) return `Set([${[...value].map((entry) => encodeCanonical(entry, seen) ?? "undefined").join(",")}])`;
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
  return encodeCanonical(value, new Set()) ?? "undefined";
}
