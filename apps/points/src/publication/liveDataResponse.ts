// spec/points/retainedFreshness.md, "The site serves each data file from the live generation, and otherwise from its own release"

/** @throws {never} */
export function dataResponse(body: string | ReadableStream<Uint8Array> | null, status: number, headers: Readonly<Record<string, string>>): Response {
  return new Response(body, { status, headers });
}
