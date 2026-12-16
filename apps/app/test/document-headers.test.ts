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
    [{ "cache-control": 'private="x,no-transform,y"', vary: "Host" }, 'private="x,no-transform,y", no-transform', "Host"],
    [{ "cache-control": 'private="x,no-transform', vary: "Host" }, 'private="x,no-transform, no-transform', "Host"],
    [{ "cache-control": 'private="x\\",no-transform,y"', vary: "Host" }, 'private="x\\",no-transform,y", no-transform', "Host"],
    [{ "cache-control": 'private="x\\",no-transform', vary: "Host" }, 'private="x\\",no-transform, no-transform', "Host"],
  ])('Append no-transform and Host without an empty list element for %o (spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host")', (init, cacheControl, vary) => {
    const headers = documentHeaders(new Response("x", { headers: init }), true);
    expect([headers.get("cache-control"), headers.get("vary")]).toEqual([cacheControl, vary]);
  });
});
