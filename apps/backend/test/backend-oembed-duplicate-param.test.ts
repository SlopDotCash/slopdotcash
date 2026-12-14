// spec/backend/blog.md, "oEmbed answers a published post's address with a player no larger than the consumer asked for"
import { describe, expect, it } from "vitest";
import { oembedQueryOf } from "../src/blog/routes.vibe";

describe("oEmbed query", () => {
  it("reads one value for each parameter", () => {
    const query = new URLSearchParams({
      url: "https://slop.cash/blog/video-post",
      format: "json",
      maxwidth: "640",
      maxheight: "360",
    });
    expect(oembedQueryOf(query)).toEqual({ format: "json", slug: "video-post", maxwidth: 640, maxheight: 360 });
  });

  it("refuses a repeated parameter instead of keeping the first value", () => {
    const repeatedWidth = new URLSearchParams("url=https%3A%2F%2Fslop.cash%2Fblog%2Fvideo-post&maxwidth=1280&maxwidth=640");
    const repeatedUrl = new URLSearchParams("url=https%3A%2F%2Fslop.cash%2Fblog%2Fvideo-post&url=https%3A%2F%2Fslop.cash%2Fblog%2Fother-post");
    const repeatedFormat = new URLSearchParams("url=https%3A%2F%2Fslop.cash%2Fblog%2Fvideo-post&format=json&format=xml");
    expect(oembedQueryOf(repeatedWidth)).toBeUndefined();
    expect(oembedQueryOf(repeatedUrl)).toBeUndefined();
    expect(oembedQueryOf(repeatedFormat)).toBeUndefined();
  });
});
