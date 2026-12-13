// spec/slopbot/historicalImport.md, "The import needs an administrator, a deployed producer and registered accepted work before the API start"

export interface HistoricalParts {
  readonly envelope: string;
  readonly bundle: Uint8Array;
}

function splitMediaType(value: string): ReadonlyArray<string> | undefined {
  const parts: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index] ?? "";
    if (quoted && char === "\\" && index + 1 < value.length) {
      current += char + (value[index + 1] ?? "");
      index += 1;
      continue;
    }
    if (char === "\"") quoted = !quoted;
    if (char === ";" && !quoted) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  if (quoted) return undefined;
  parts.push(current);
  return parts;
}

function isJsonMediaType(value: string): boolean {
  const split = splitMediaType(value);
  if (split === undefined) return false;
  const [mediaType, ...params] = split;
  if ((mediaType ?? "").trim().toLowerCase() !== "application/json") return false;
  const token = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/u;
  const quotedString = /^"(?:[^"\\]|\\.)*"$/u;
  for (const param of params) {
    const equals = param.indexOf("=");
    if (equals === -1) return false;
    const rawKey = param.slice(0, equals).trim().toLowerCase();
    const rawValue = param.slice(equals + 1).trim();
    const quoted = quotedString.test(rawValue);
    const value = quoted ? rawValue.slice(1, -1) : rawValue;
    if (!token.test(rawKey) || value === "" || (!quoted && !token.test(rawValue))) return false;
    if (rawKey === "charset" && value.toLowerCase() !== "utf-8") return false;
  }
  return true;
}

/** @throws {never} */
export async function historicalParts(bytes: Uint8Array<ArrayBuffer>, contentType: string): Promise<HistoricalParts | undefined> {
  let response: Response;
  try {
    response = new Response(bytes, { headers: { "content-type": contentType } });
  } catch {
    return undefined;
  }
  const form = await response.formData().catch(() => undefined);
  if (form === undefined) return undefined;
  const keys = [...form.keys()].sort();
  if (keys.length !== 2 || keys[0] !== "bundle" || keys[1] !== "envelope") return undefined;
  const envelope = form.get("envelope");
  const bundle = form.get("bundle");
  if (!(envelope instanceof File) || !isJsonMediaType(envelope.type) || !(bundle instanceof File) || bundle.size === 0) return undefined;
  const envelopeBytes = await envelope.arrayBuffer().catch(() => undefined);
  const bundleBytes = await bundle.arrayBuffer().catch(() => undefined);
  if (envelopeBytes === undefined || bundleBytes === undefined) return undefined;
  const text = utf8Text(new Uint8Array(envelopeBytes));
  return text === undefined ? undefined : { envelope: text, bundle: new Uint8Array(bundleBytes) };
}

/** @throws {never} */
export function utf8Text(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function bundleStream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes.slice());
      controller.close();
    },
  });
}
