// spec/slopbot/valueRequests.md, "A value job's GitHub read reuses a stored answer only when GitHub confirms it unchanged"
import { HttpClientResponse } from "effect/http";
import type { HttpClientRequest } from "effect/http";

const encodingHeaders = new Set(["content-encoding", "content-length", "transfer-encoding"]);

export type Peeked = { readonly kind: "whole"; readonly bytes: Uint8Array } | { readonly kind: "large"; readonly response: HttpClientResponse.HttpClientResponse };

function decodedHeaders(headers: Readonly<Record<string, string>>): Array<[string, string]> {
  return Object.entries(headers).filter(([name]) => !encodingHeaders.has(name.toLowerCase()));
}

/** @throws {RangeError} */
export function replayedAnswer(request: HttpClientRequest.HttpClientRequest, status: number, headers: Readonly<Record<string, string>>, bytes: Uint8Array): HttpClientResponse.HttpClientResponse {
  return HttpClientResponse.fromWeb(request, new Response(bytes.slice(), { status, headers: decodedHeaders(headers) }));
}

function joined(chunks: ReadonlyArray<Uint8Array>, total: number): Uint8Array {
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** @throws {Error} */
export async function peeked(request: HttpClientRequest.HttpClientRequest, response: HttpClientResponse.HttpClientResponse, limitBytes: number): Promise<Peeked | undefined> {
  if (!Number.isSafeInteger(limitBytes) || limitBytes < 0) return undefined;
  const web = HttpClientResponse.toWeb(response);
  if (web._tag === "None") return undefined;
  const source = web.value;
  if (source.body === null) return { kind: "whole", bytes: new Uint8Array(0) };
  const body: ReadableStream<Uint8Array> = source.body;
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const next = await reader.read();
    if (next.done) return { kind: "whole", bytes: joined(chunks, total) };
    chunks.push(next.value);
    total += next.value.byteLength;
    if (total > limitBytes) break;
  }
  const head = [...chunks];
  const rest = new ReadableStream<Uint8Array>({
    pull: async (controller) => {
      const queued = head.shift();
      if (queued !== undefined) return controller.enqueue(queued);
      const next = await reader.read();
      if (next.done) return controller.close();
      controller.enqueue(next.value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
  const headers: Array<[string, string]> = [];
  source.headers.forEach((value, name) => {
    if (!encodingHeaders.has(name)) headers.push([name, value]);
  });
  return { kind: "large", response: HttpClientResponse.fromWeb(request, new Response(rest, { status: source.status, headers })) };
}
