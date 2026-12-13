// spec/frontend/blog.md, "Story: Read the blog"; spec/backend/blog.md, "A video post shares its video, and any other post shares its title"; spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"

function listed(value: string | null, token: string): boolean {
  if (value === null) return false;
  const elements: string[] = [];
  let element = "";
  let quoted = false;
  let escaped = false;
  for (const ch of value) {
    if (escaped) {
      element += ch;
      escaped = false;
    } else if (quoted && ch === "\\") {
      element += ch;
      escaped = true;
    } else if (ch === '"') {
      element += ch;
      quoted = !quoted;
    } else if (ch === "," && !quoted) {
      elements.push(element);
      element = "";
    } else {
      element += ch;
    }
  }
  elements.push(element);
  return elements.some((part) => part.trim().toLowerCase().split("=", 1)[0]?.trim() === token);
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
