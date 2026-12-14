// spec/points/retainedFreshness.md, "The site serves each data file from the live generation, and otherwise from its own release"

const nullBodyStatuses = new Set([204, 205, 304]);

/** @throws {never} */
export function dataResponse(body: string | ReadableStream<Uint8Array> | null, status: number, headers: Readonly<Record<string, string>>): Response {
  return new Response(nullBodyStatuses.has(status) ? null : body, { status, headers });
}
