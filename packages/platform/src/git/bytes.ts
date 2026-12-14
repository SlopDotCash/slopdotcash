// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { sha1 } from "@noble/hashes/legacy.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

const strict = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const loose = new TextDecoder("utf-8", { ignoreBOM: true });

/** @throws {never} */
export function utf8Text(bytes: Uint8Array): string | undefined {
  try {
    return strict.decode(bytes);
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function lossyText(bytes: Uint8Array): string {
  return loose.decode(bytes);
}

/** @throws {never} */
export function textBytes(text: string): Uint8Array {
  return utf8ToBytes(text);
}

/** @throws {never} */
export function concatBytes(chunks: ReadonlyArray<Uint8Array>): Uint8Array {
  const joined = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }
  return joined;
}

/** @throws {never} */
export function hexOf(bytes: Uint8Array): string {
  return bytesToHex(bytes);
}

/** @throws {never} */
export function sha256Of(data: string | Uint8Array): string {
  return bytesToHex(sha256(typeof data === "string" ? utf8ToBytes(data) : data));
}

/** @throws {never} */
export function gitObjectId(kind: "blob" | "tree" | "commit", body: Uint8Array): string {
  return bytesToHex(sha1.create().update(utf8ToBytes(`${kind} ${body.length}\0`)).update(body).digest());
}

function duplicateKey(text: string): boolean {
  let at = 0;
  const skip = () => {
    while (at < text.length && " \t\n\r".includes(text[at] ?? "")) at += 1;
  };
  const string = (): string => {
    const start = at;
    at += 1;
    while (at < text.length) {
      if (text[at] === "\\") at += 2;
      else if (text[at] === '"') {
        at += 1;
        break;
      } else at += 1;
    }
    return JSON.parse(text.slice(start, at)) as string;
  };
  const value = (): boolean => {
    skip();
    if (text[at] === "{") {
      at += 1;
      const keys = new Set<string>();
      skip();
      if (text[at] === "}") {
        at += 1;
        return false;
      }
      for (;;) {
        skip();
        const key = string();
        if (keys.has(key)) return true;
        keys.add(key);
        skip();
        at += 1;
        if (value()) return true;
        skip();
        if (text[at] !== ",") break;
        at += 1;
      }
      at += 1;
      return false;
    }
    if (text[at] === "[") {
      at += 1;
      skip();
      if (text[at] === "]") {
        at += 1;
        return false;
      }
      for (;;) {
        if (value()) return true;
        skip();
        if (text[at] !== ",") break;
        at += 1;
      }
      at += 1;
      return false;
    }
    if (text[at] === '"') string();
    else while (at < text.length && !",}] \t\n\r".includes(text[at] ?? "")) at += 1;
    return false;
  };
  return value();
}

/** @throws {never} */
export function parsedJson(text: string): { readonly value: unknown } | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return duplicateKey(text) ? undefined : { value };
  } catch {
    return undefined;
  }
}
