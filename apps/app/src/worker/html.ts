// spec/frontend/blog.md, "Story: Read the blog"; spec/backend/blog.md, "A video post shares its video, and any other post shares its title"; spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"

function listed(value: string | null, token: string): boolean {
  if (value === null) return false;
  let directives = "";
  let quoted = false;
  let escaped = false;
  for (const character of value) {
    if (quoted) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') quoted = false;
    } else if (character === '"') quoted = true;
    else directives += character;
  }
  return directives.toLowerCase().split(/\s*,\s*/u).includes(token);
}

/** @throws {never} */
export function documentHeaders(response: Response, perHost: boolean): Headers {
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  const present = (value: string | null): string | null => (value !== null && /[^\s,]/u.test(value) ? value : null);
  const cacheControl = present(headers.get("cache-control"));
  if (!listed(cacheControl, "no-transform")) headers.set("cache-control", cacheControl === null ? "no-transform" : `${cacheControl}, no-transform`);
  const vary = present(headers.get("vary"));
  if (perHost && !listed(vary, "host")) headers.set("vary", vary === null ? "Host" : `${vary}, Host`);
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
