const mapTag = "$map";
const setTag = "$set";
const partTag = "$part";
const partsTag = "$parts";
const bytesTag = "$bytes";
const bigintTag = "$bigint";
const undefinedTag = "$undefined";
const tags: ReadonlySet<string> = new Set([mapTag, setTag, partTag, partsTag, bytesTag, bigintTag, undefinedTag]);
export const longestPart = 256;

type Fields = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is Fields {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isPlain(value: Fields): boolean {
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}

function isItem(value: unknown): value is Fields {
  return isRecord(value) && typeof value["id"] === "string" && isPlain(value);
}

function byText(left: readonly [string, unknown], right: readonly [string, unknown]): number {
  return left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0;
}

function children(value: object): Iterable<unknown> {
  if (value instanceof Map) return [...(value as ReadonlyMap<unknown, unknown>).entries()].flat();
  if (value instanceof Set || Array.isArray(value)) return value as Iterable<unknown>;
  return Object.values(value as Fields);
}

function repeatedItems(root: unknown): ReadonlySet<object> {
  const seen = new Set<object>();
  const repeated = new Set<object>();
  const pending: unknown[] = [root];
  while (pending.length > 0) {
    const value = pending.pop();
    if (value === null || typeof value !== "object") continue;
    if (isItem(value)) {
      if (seen.has(value)) {
        repeated.add(value);
        continue;
      }
      seen.add(value);
    }
    for (const child of children(value)) if (child !== null && typeof child === "object") pending.push(child);
  }
  return repeated;
}

/** @throws {Error} */
export function writtenInParts(root: unknown, emit: (part: string) => void): string {
  const repeated = repeatedItems(root);
  const known = new Map<object, number>();
  let parts = 0;

  function part(value: unknown): number {
    emit(JSON.stringify(value));
    parts += 1;
    return parts - 1;
  }

  function list(items: ReadonlyArray<unknown>): unknown {
    if (items.length <= longestPart) return items;
    const numbers: number[] = [];
    for (let from = 0; from < items.length; from += longestPart) numbers.push(part(items.slice(from, from + longestPart)));
    return { [partsTag]: numbers };
  }

  function mapped<T>(items: ReadonlyArray<T>, write: (item: T) => unknown): unknown {
    if (items.length <= longestPart) return items.map(write);
    const numbers: number[] = [];
    for (let from = 0; from < items.length; from += longestPart) numbers.push(part(items.slice(from, from + longestPart).map(write)));
    return { [partsTag]: numbers };
  }

  function member(value: unknown): unknown {
    return value === undefined ? { [undefinedTag]: true } : written(value);
  }

  function fields(value: Fields): unknown {
    if (!isPlain(value)) throw new Error(`non-plain object (${Object.prototype.toString.call(value)})`);
    const keys = Object.keys(value).sort();
    const [only] = keys;
    if (keys.length === 1 && only !== undefined && tags.has(only)) throw new Error(`record whose only key is ${only}`);
    const copy: Record<string, unknown> = {};
    for (const key of keys) {
      const item = value[key];
      if (item !== undefined) copy[key] = field(key, item);
    }
    return copy;
  }

  function field(key: string, item: unknown): unknown {
    try {
      return written(item);
    } catch (error) {
      throw new Error(`${key}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  }

  function written(value: unknown): unknown {
    if (typeof value === "number") {
      if (!Number.isFinite(value)) throw new Error("non-finite number");
      return value;
    }
    if (typeof value === "bigint") return { [bigintTag]: value.toString() };
    if (ArrayBuffer.isView(value)) {
      // Only a plain Uint8Array is bytes here. Every other view (a
      // Buffer or subclass, another typed array, a DataView, a
      // cross-realm Uint8Array) is refused as non-plain bytes at this
      // guard, never walked as a record: isView reads the internal
      // slots, so it sees views instanceof Uint8Array cannot.
      if (Object.getPrototypeOf(value) !== Uint8Array.prototype) throw new Error(`non-plain bytes (${Object.prototype.toString.call(value)})`);
      return { [bytesTag]: [...(value as Uint8Array)] };
    }
    if (typeof value === "function" || typeof value === "symbol") throw new Error(`${typeof value} value`);
    if (value instanceof Map) {
      const entries = [...value.entries()].map(([key, item]) => {
        const name = member(key);
        return [JSON.stringify(name), [name, item] as const] as const;
      }).sort(byText);
      return { [mapTag]: mapped(entries, ([, [name, item]]) => [name, member(item)]) };
    }
    if (value instanceof Set) {
      const items = [...value.values()].map((item) => {
        const copy = member(item);
        return [JSON.stringify(copy), copy] as const;
      }).sort(byText);
      return { [setTag]: list(items.map(([, copy]) => copy)) };
    }
    if (Array.isArray(value)) return mapped(value as ReadonlyArray<unknown>, (item) => member(item));
    if (!isRecord(value)) return value;
    if (!repeated.has(value)) return fields(value);
    const earlier = known.get(value);
    if (earlier !== undefined) return { [partTag]: earlier };
    const number = part(fields(value));
    known.set(value, number);
    return { [partTag]: number };
  }

  return JSON.stringify(written(root));
}

/** @throws {Error} */
export function revivedFromParts(root: unknown, parts: Iterable<unknown>): unknown {
  const read: unknown[] = [];

  function at(number: unknown): unknown {
    if (typeof number !== "number" || !Number.isInteger(number) || number < 0 || number >= read.length) throw new Error("a part names one that does not precede it");
    return read[number];
  }

  function items(value: unknown): ReadonlyArray<unknown> {
    const copy = revived(value);
    if (!Array.isArray(copy)) throw new Error("a collection is not a list");
    return copy as ReadonlyArray<unknown>;
  }

  function revived(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(revived);
    if (!isRecord(value)) return value;
    const keys = Object.keys(value);
    const [only] = keys;
    if (keys.length === 1 && only !== undefined && tags.has(only)) {
      const held = value[only];
      if (only === partTag) return at(held);
      if (only === undefinedTag) return undefined;
      if (only === bigintTag) return BigInt(String(held));
      if (only === bytesTag) return Uint8Array.from(held as ReadonlyArray<number>);
      if (only === partsTag) {
        if (!Array.isArray(held)) throw new Error("a list of parts is not a list");
        return (held as ReadonlyArray<unknown>).flatMap((number) => at(number) as ReadonlyArray<unknown>);
      }
      if (only === setTag) {
        const set = new Set<unknown>();
        for (const item of items(held)) {
          if (set.has(item)) throw new Error("a set holds a repeated member");
          set.add(item);
        }
        return set;
      }
      const map = new Map<unknown, unknown>();
      for (const entry of items(held)) {
        const pair = entry as ReadonlyArray<unknown>;
        if (map.has(pair[0])) throw new Error("a map holds a repeated key");
        map.set(pair[0], pair[1]);
      }
      return map;
    }
    const copy: Record<string, unknown> = {};
    for (const key of keys) copy[key] = revived(value[key]);
    return copy;
  }

  for (const part of parts) read.push(revived(part));
  return revived(root);
}

export interface ReadDocument {
  readonly header: Fields;
  readonly parts: Iterable<unknown>;
  readonly body: unknown;
}

const newline = 10;
const opening = ',"parts":[';

function* lines(bytes: Uint8Array, from: number, to: number): Generator<string> {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let start = from;
  while (start < to) {
    const found = bytes.indexOf(newline, start);
    const end = found < 0 || found > to ? to : found;
    const text = decoder.decode(bytes.subarray(start, end));
    if (text !== "") yield text;
    start = end + 1;
  }
}

function* parsedParts(bytes: Uint8Array, from: number, to: number): Generator<unknown> {
  for (const line of lines(bytes, from, to)) yield JSON.parse(line.endsWith(",") ? line.slice(0, -1) : line) as unknown;
}

/** @throws {Error} */
export function documentLines(header: Fields, body: unknown, emit: (line: string) => void): void {
  emit(`${JSON.stringify(header).slice(0, -1)}${opening}\n`);
  let first = true;
  const root = writtenInParts(body, (part) => {
    emit(first ? part : `,\n${part}`);
    first = false;
  });
  emit(`\n],"collection":\n${root}\n}\n`);
}

/** @throws {Error} */
export function readDocument(bytes: Uint8Array): ReadDocument {
  const firstEnd = bytes.indexOf(newline);
  const head = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, firstEnd < 0 ? Math.min(bytes.length, 65_536) : firstEnd));
  if (firstEnd >= 0 && head.endsWith(opening)) {
    const closing = new TextEncoder().encode('\n],"collection":\n');
    const at = lastIndexOf(bytes, closing);
    if (at < 0) throw new Error("the file is cut off");
    const tail = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(at + closing.length));
    if (!tail.endsWith("\n}\n")) throw new Error("the file is cut off");
    return {
      header: JSON.parse(`${head.slice(0, -opening.length)}}`) as Fields,
      parts: parsedParts(bytes, firstEnd + 1, at),
      body: JSON.parse(tail.slice(0, -3)) as unknown,
    };
  }
  const whole = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  if (!isRecord(whole)) throw new Error("not an object");
  const { parts, collection, ...header } = whole;
  return { header, parts: Array.isArray(parts) ? parts as ReadonlyArray<unknown> : [], body: collection };
}

function lastIndexOf(bytes: Uint8Array, wanted: Uint8Array): number {
  const [first] = wanted;
  if (first === undefined) return -1;
  for (let at = bytes.lastIndexOf(first); at >= 0; at = at === 0 ? -1 : bytes.lastIndexOf(first, at - 1)) {
    if (wanted.every((byte, offset) => bytes[at + offset] === byte)) return at;
  }
  return -1;
}
