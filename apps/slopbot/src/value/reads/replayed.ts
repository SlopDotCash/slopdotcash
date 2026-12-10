// spec/slopbot/valueRequests.md, "A value job's GitHub read reuses a stored answer only when GitHub confirms it unchanged"
import { HttpClientResponse } from "effect/http";
import type { HttpClientRequest } from "effect/http";

/** @throws {RangeError} */
export function replayedAnswer(request: HttpClientRequest.HttpClientRequest, status: number, headers: Readonly<Record<string, string>>, bytes: Uint8Array): HttpClientResponse.HttpClientResponse {
  return HttpClientResponse.fromWeb(request, new Response(bytes.slice(), { status, headers: Object.entries(headers) }));
}
