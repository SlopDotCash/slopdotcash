// spec/frontend/blog.md, "Story: Read the blog"; spec/backend/blog.md, "A video post shares its video, and any other post shares its title"; spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"

function listed(value: string | null, token: string): boolean {
  return value !== null && value.toLowerCase().split(/\s*,\s*/u).includes(token);
}

/** @throws {never} */
export function documentHeaders(response: Response, perHost: boolean): Headers {
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  const present = (value: string | null): string | null => {
    const trimmed = value?.replace(/^[\s,]+|[\s,]+$/gu, "") ?? "";
    return trimmed === "" ? null : trimmed;
  };
  const cacheControl = present(headers.get("cache-control"));
  if (!listed(cacheControl, "no-transform")) headers.set("cache-control", cacheControl === null ? "no-transform" : `${cacheControl}, no-transform`);
  else if (cacheControl !== null) headers.set("cache-control", cacheControl);
  const vary = present(headers.get("vary"));
  if (perHost && !listed(vary, "host")) headers.set("vary", vary === null ? "Host" : `${vary}, Host`);
  else if (perHost && vary !== null) headers.set("vary", vary);
  return headers;
}

/** @throws {never} */
export function unconditional(request: Request): Request {
  const headers = new Headers(request.headers);
  for (const name of ["if-none-match", "if-modified-since"]) headers.delete(name);
  return new Request(request, { headers });
}

/** @throws {never} */
export function unvalidated(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const name of ["etag", "last-modified"]) headers.delete(name);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** @throws {never} */
export function document(response: Response, headers: Headers, html?: string): Response {
  return new Response(html ?? response.body, { status: response.status, statusText: response.statusText, headers });
}

/** @throws {never} */
export function refusal(status: number, headers: Readonly<Record<string, string>> = {}): Response {
  return new Response(null, { status, headers: { "cache-control": "no-store", ...headers } });
}

/** @throws {never} */
export function xmlDocument(xml: string | null, contentType: string): Response {
  return new Response(xml, { headers: { "content-type": contentType, "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" } });
}
