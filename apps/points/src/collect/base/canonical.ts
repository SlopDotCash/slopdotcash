const mapTag = "$map";
const setTag = "$set";

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function byText(left: unknown, right: unknown): number {
  const a = JSON.stringify(left);
  const b = JSON.stringify(right);
  return a < b ? -1 : a > b ? 1 : 0;
}

function member(value: unknown, where: string): unknown {
  if (value === undefined) throw new Error(`undefined inside ${where}`);
  return written(value);
}

/** @throws {Error} */
export function written(value: unknown): unknown {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("non-finite number");
    return value;
  }
  if (typeof value === "bigint" || typeof value === "function" || typeof value === "symbol") throw new Error(`${typeof value} value`);
  if (value instanceof Map) return { [mapTag]: [...value.entries()].map(([key, item]) => [member(key, "a Map"), member(item, "a Map")] as const).sort(byText) };
  if (value instanceof Set) return { [setTag]: [...value.values()].map((item) => member(item, "a Set")).sort(byText) };
  if (Array.isArray(value)) return value.map((item) => member(item, "an array"));
  if (isRecord(value)) {
    const prototype = Object.getPrototypeOf(value) as unknown;
    if (prototype !== Object.prototype && prototype !== null) throw new Error("non-plain object");
    const keys = Object.keys(value).sort();
    if (keys.length === 1 && (keys[0] === mapTag || keys[0] === setTag)) throw new Error(`record whose only key is ${keys[0]}`);
    const copy: Record<string, unknown> = {};
    for (const key of keys) {
      const item = value[key];
      if (item !== undefined) copy[key] = written(item);
    }
    return copy;
  }
  return value;
}

/** @throws {Error} */
export function revived(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(revived);
  if (!isRecord(value)) return value;
  const keys = Object.keys(value);
  const entries = value[mapTag];
  if (keys.length === 1 && Array.isArray(entries)) {
    const seen = new Set<string>();
    return new Map(entries.map((entry) => {
      if (!Array.isArray(entry) || entry.length !== 2) throw new Error("malformed $map entry in a saved collection base");
      const key = revived(entry[0]);
      const text = JSON.stringify(written(key));
      if (seen.has(text)) throw new Error("duplicate $map key in a saved collection base");
      seen.add(text);
      return [key, revived(entry[1])] as const;
    }));
  }
  const members = value[setTag];
  if (keys.length === 1 && Array.isArray(members)) {
    const seen = new Set<string>();
    return new Set(members.map((member) => {
      const revivedMember = revived(member);
      const text = JSON.stringify(written(revivedMember));
      if (seen.has(text)) throw new Error("duplicate $set member in a saved collection base");
      seen.add(text);
      return revivedMember;
    }));
  }
  const copy: Record<string, unknown> = {};
  for (const key of keys) copy[key] = revived(value[key]);
  return copy;
}
