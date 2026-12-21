// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { Arbitrary } from "effect";
import { type Contract, contract } from "vibestack/testing";

function tagged(value: unknown, seen: Set<object> = new Set()): unknown {
  if (value !== null && typeof value === "object") {
    if (seen.has(value)) return { $circular: true };
    seen.add(value);
    try {
      return taggedInner(value, seen);
    } finally {
      seen.delete(value);
    }
  }
  return taggedInner(value, seen);
}

function taggedInner(value: unknown, seen: Set<object>): unknown {
  if (typeof value === "bigint") return { $bigint: String(value) };
  if (value === undefined) return { $undefined: true };
  if (typeof value === "number" && !Number.isFinite(value)) return { $number: String(value) };
  if (Object.is(value, -0)) return { $number: "-0" };
  if (value instanceof Date) return { $date: Number.isNaN(value.getTime()) ? "invalid" : value.toISOString() };
  if (value instanceof Map) return { $map: [...value].map(([key, entry]) => [tagged(key, seen), tagged(entry, seen)]) };
  if (value instanceof Set) return { $set: [...value].map((entry) => tagged(entry, seen)) };
  if (typeof value === "function") return { $function: value.name };
  if (typeof value === "symbol") return { $symbol: value.description ?? "" };
  if (Array.isArray(value)) return value.map((entry) => tagged(entry, seen));
  if (value !== null && typeof value === "object") {
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      const payload =
        value instanceof RegExp
          ? `${value.source}/${value.flags}`
          : value instanceof Error
            ? `${value.name}:${value.message}`
            : value instanceof Number || value instanceof String || value instanceof Boolean || value instanceof Symbol || value instanceof BigInt
              ? tagged(value.valueOf(), seen)
              : ArrayBuffer.isView(value)
                ? [...new Uint8Array(value.buffer, value.byteOffset, value.byteLength)]
                : value instanceof ArrayBuffer
                  ? [...new Uint8Array(value)]
                  : null;
      return {
        $nonPlain: {
          name: (value as { constructor?: { name?: string } }).constructor?.name ?? "Object",
          payload,
          entries: Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, tagged(entry, seen)])),
        },
      };
    }
    return { $object: Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, tagged(entry, seen)])) };
  }
  return value;
}

export const shown = (value: unknown) => String(JSON.stringify(tagged(value)));

export function vectors<I, O>(cases: ReadonlyArray<readonly [I, O]>, run: (input: I) => O): Contract<ReadonlyArray<readonly [I, O]>, string[]> {
  return contract({
    input: Arbitrary.Constant(cases),
    run: (all) => all.map(([input]) => shown(run(input))),
    invariant: (all, outcomes) => all.every(([, expected], index) => outcomes[index] === shown(expected)),
  });
}
