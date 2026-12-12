// spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"
import { describe, expect, test } from "vitest";
import { documentHeaders } from "../src/worker/html.ts";

describe("document headers", () => {
  test.each([
    [{ "cache-control": "", vary: "" }, "no-transform", "Host"],
    [{ "cache-control": ",", vary: "," }, "no-transform", "Host"],
    [{ "cache-control": "public", vary: "Accept-Encoding" }, "public, no-transform", "Accept-Encoding, Host"],
    [{ "cache-control": "public, no-transform", vary: "Host" }, "public, no-transform", "Host"],
    [{}, "no-transform", "Host"],
  ])('Append no-transform and Host without an empty list element for %o (spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host")', (init, cacheControl, vary) => {
    const headers = documentHeaders(new Response("x", { headers: init }), true);
    expect([headers.get("cache-control"), headers.get("vary")]).toEqual([cacheControl, vary]);
  });
});

describe("document headers edge commas", () => {
  test("strips leading and trailing commas before appending, keeping interior values intact", () => {
    const trailing = documentHeaders(new Response("x", { headers: { "cache-control": "public,", vary: "Accept-Encoding," } }), true);
    expect([trailing.get("cache-control"), trailing.get("vary")]).toEqual(["public, no-transform", "Accept-Encoding, Host"]);
    const leading = documentHeaders(new Response("x", { headers: { "cache-control": ", public", vary: ", Accept-Encoding" } }), true);
    expect([leading.get("cache-control"), leading.get("vary")]).toEqual(["public, no-transform", "Accept-Encoding, Host"]);
    const quoted = documentHeaders(new Response("x", { headers: { "cache-control": 'private="a,b",', vary: "Host" } }), true);
    expect([quoted.get("cache-control"), quoted.get("vary")]).toEqual(['private="a,b", no-transform', "Host"]);
  });
});
