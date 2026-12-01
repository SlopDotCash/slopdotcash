// spec/slopbot/historicalImport.md, "The import needs an administrator, a deployed producer and registered accepted work before the API start"

export interface HistoricalParts {
  readonly envelope: string;
  readonly bundle: Uint8Array;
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
  if (!(envelope instanceof File) || envelope.type !== "application/json" || !(bundle instanceof File) || bundle.size === 0) return undefined;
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
