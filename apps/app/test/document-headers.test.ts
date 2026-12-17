// spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"; spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, test } from "vitest";
import { documentHeaders, xmlDocument } from "../src/worker/html.ts";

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

  test('A HEAD answer for a blog file names the byte length its GET would send, with no body (spec/frontend/blog.md, "Story: Read the blog")', async () => {
    const xml = "<rss><channel><title>Slop — blog</title></channel></rss>";
    const bytes = new TextEncoder().encode(xml).length;
    const head = xmlDocument(xml, "application/rss+xml; charset=utf-8", true);
    expect(head.headers.get("content-length")).toBe(String(bytes));
    expect(await head.text()).toBe("");
    const get = xmlDocument(xml, "application/rss+xml; charset=utf-8");
    expect(get.headers.get("content-length")).toBe(String(bytes));
    expect(await get.text()).toBe(xml);
  });
});
