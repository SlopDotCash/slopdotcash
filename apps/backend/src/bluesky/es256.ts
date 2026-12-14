// spec/backend/blueskyReply.md, "A sign-in asks the account's own authorization server for permission to create posts and nothing else"

export interface PublicJwk {
  readonly kty: "EC";
  readonly crv: "P-256";
  readonly x: string;
  readonly y: string;
}

export interface PrivateJwk extends PublicJwk {
  readonly d: string;
}

export type JwtFields = Readonly<Record<string, unknown>>;

const es256 = { name: "ECDSA", namedCurve: "P-256" } as const;
const signing = { name: "ECDSA", hash: "SHA-256" } as const;
const coordinate = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/u;

/** @throws {never} */
function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** @throws {never} */
function encoded(fields: JwtFields): string {
  return base64url(new TextEncoder().encode(JSON.stringify(fields)));
}

/** @throws {never} */
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** @throws {never} */
function parsed(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** @throws {never} */
function hasDuplicateTopLevelKey(text: string): boolean {
  const keys = new Set<string>();
  let depth = 0;
  let index = 0;
  while (index < text.length) {
    const character = text[index] ?? "";
    if (character === '"') {
      let end = index + 1;
      while (end < text.length && text[end] !== '"') end += text[end] === "\\" ? 2 : 1;
      if (depth === 1) {
        let next = end + 1;
        while (next < text.length && /\s/u.test(text[next] ?? "")) next += 1;
        if (text[next] === ":") {
          const key = parsed(text.slice(index, end + 1));
          if (typeof key === "string") {
            if (keys.has(key)) return true;
            keys.add(key);
          }
        }
      }
      index = end + 1;
      continue;
    }
    if (character === "{" || character === "[") depth += 1;
    if (character === "}" || character === "]") depth -= 1;
    index += 1;
  }
  return false;
}

/** @throws {never} */
export function privateJwkOf(text: string): PrivateJwk | undefined {
  if (hasDuplicateTopLevelKey(text)) return undefined;
  const value = parsed(text);
  if (!isRecord(value) || value.kty !== "EC" || value.crv !== "P-256") return undefined;
  const { d, x, y } = value;
  if (typeof d !== "string" || typeof x !== "string" || typeof y !== "string") return undefined;
  if (!coordinate.test(d) || !coordinate.test(x) || !coordinate.test(y)) return undefined;
  return { kty: "EC", crv: "P-256", x, y, d };
}

/** @throws {never} */
export function publicJwkOf(key: PublicJwk): PublicJwk {
  return { kty: "EC", crv: "P-256", x: key.x, y: key.y };
}

export async function sha256Base64url(text: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}

export async function thumbprintOf(key: PublicJwk): Promise<string> {
  return sha256Base64url(JSON.stringify({ crv: "P-256", kty: "EC", x: key.x, y: key.y }));
}

export async function generatedPrivateJwk(): Promise<PrivateJwk> {
  const pair = await crypto.subtle.generateKey(es256, true, ["sign", "verify"]);
  const made = privateJwkOf(JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey)));
  if (made === undefined) throw new Error("The generated key is not a P-256 private JWK");
  return made;
}

export async function signedJwt(key: PrivateJwk, header: JwtFields, payload: JwtFields): Promise<string> {
  const imported = await crypto.subtle.importKey("jwk", { kty: key.kty, crv: key.crv, x: key.x, y: key.y, d: key.d }, es256, false, ["sign"]);
  const signed = `${encoded({ ...header, alg: "ES256" })}.${encoded(payload)}`;
  const signature = new Uint8Array(await crypto.subtle.sign(signing, imported, new TextEncoder().encode(signed)));
  return `${signed}.${base64url(signature)}`;
}

export async function usablePrivateJwk(text: string): Promise<PrivateJwk | undefined> {
  const key = privateJwkOf(text);
  if (key === undefined) return undefined;
  try {
    await signedJwt(key, {}, {});
    return key;
  } catch {
    return undefined;
  }
}
