// spec/slopbot/historicalImport.md, "The import needs an administrator, a deployed producer and registered accepted work before the API start"

export interface HistoricalParts {
  readonly envelope: string;
  readonly bundle: Uint8Array;
}

function isJsonMediaType(value: string): boolean {
  const [mediaType, ...params] = value.split(";");
  if ((mediaType ?? "").trim().toLowerCase() !== "application/json") return false;
  for (const param of params) {
    const [rawKey, rawValue] = param.split("=", 2);
    if ((rawKey ?? "").trim().toLowerCase() === "charset") {
      const charset = (rawValue ?? "").trim().replace(/^"|"$/gu, "").toLowerCase();
      if (charset !== "utf-8") return false;
    }
  }
  return true;
}

/** @throws {never} */
export async function historicalParts(bytes: Uint8Array<ArrayBuffer>, contentType: string): Promise<HistoricalParts | undefined> {
  const form = await new Response(bytes, { headers: { "content-type": contentType } }).formData().catch(() => undefined);
  if (form === undefined || [...form.keys()].sort().join() !== "bundle,envelope") return undefined;
  const envelope = form.get("envelope");
  const bundle = form.get("bundle");
  if (!(envelope instanceof File) || !isJsonMediaType(envelope.type) || !(bundle instanceof File) || bundle.size === 0) return undefined;
  const text = utf8Text(new Uint8Array(await envelope.arrayBuffer()));
  return text === undefined ? undefined : { envelope: text, bundle: new Uint8Array(await bundle.arrayBuffer()) };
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
