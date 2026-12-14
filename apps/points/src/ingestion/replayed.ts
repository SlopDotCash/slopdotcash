// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { HttpClientResponse } from "effect/http";
import type { HttpClientRequest } from "effect/http";

const bodiless = new Set([204, 205, 304]);

/** @throws {RangeError} */
export function replayed(request: HttpClientRequest.HttpClientRequest, status: number, headers: Readonly<Record<string, string>>, bytes: Uint8Array): HttpClientResponse.HttpClientResponse {
  const carried = Number.isInteger(status) && status >= 200 && status <= 599 ? status : 500;
  return HttpClientResponse.fromWeb(request, new Response(bodiless.has(carried) ? null : bytes.slice(), { status: carried, headers: Object.entries(headers) }));
}
