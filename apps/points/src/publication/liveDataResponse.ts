// spec/points/retainedFreshness.md, "The site serves each data file from the live generation, and otherwise from its own release"

const bodiless = new Set([204, 205, 304]);

/** @throws {never} */
export function dataResponse(body: string | ReadableStream<Uint8Array> | null, status: number, headers: Readonly<Record<string, string>>): Response {
  const usable = Number.isInteger(status) && status >= 200 && status <= 599 ? status : 502;
  return new Response(bodiless.has(usable) ? null : body, { status: usable, headers });
}
