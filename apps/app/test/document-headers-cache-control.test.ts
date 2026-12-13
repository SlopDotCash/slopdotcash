// spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"
import { describe, expect, test } from "vitest";
import { documentHeaders } from "../src/worker/html.ts";

describe("document headers cache-control directives", () => {
  test('a no-transform word inside a quoted cache-control value does not count as the directive (spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host")', () => {
    const quoted = documentHeaders(new Response("x", { headers: { "cache-control": 'public, x-note="a, no-transform, b"', vary: "Accept-Encoding" } }), true);
    expect([quoted.get("cache-control"), quoted.get("vary")]).toEqual(['public, x-note="a, no-transform, b", no-transform', "Accept-Encoding, Host"]);

    const escaped = documentHeaders(new Response("x", { headers: { "cache-control": 'public, x-note="a\\", no-transform, b"' } }), false);
    expect(escaped.get("cache-control")).toBe('public, x-note="a\\", no-transform, b", no-transform');

    const present = documentHeaders(new Response("x", { headers: { "cache-control": 'public, x-note="a, b", no-transform', vary: "Host" } }), true);
    expect([present.get("cache-control"), present.get("vary")]).toEqual(['public, x-note="a, b", no-transform', "Host"]);
  });
});
