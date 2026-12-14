// spec/slopbot/valueRequests.md, "Story: Claim each due request alone for its pull request"
import { HttpClientRequest, HttpClientResponse } from "effect/http";
import { describe, expect, it } from "vitest";
import { peeked } from "../src/value/reads/replayed.ts";

const request = HttpClientRequest.get("https://example.com/read");

describe("peeked limit", () => {
  it("refuses a non-finite or fractional limit instead of reading the whole body", async () => {
    const whole = await peeked(request, HttpClientResponse.fromWeb(request, new Response("hello world")), 100);
    expect(whole?.kind).toBe("whole");
    const large = await peeked(request, HttpClientResponse.fromWeb(request, new Response("hello world")), 4);
    expect(large?.kind).toBe("large");
    expect(await peeked(request, HttpClientResponse.fromWeb(request, new Response("hello world")), Number.NaN)).toBeUndefined();
    expect(await peeked(request, HttpClientResponse.fromWeb(request, new Response("hello world")), Number.POSITIVE_INFINITY)).toBeUndefined();
    expect(await peeked(request, HttpClientResponse.fromWeb(request, new Response("hello world")), -1)).toBeUndefined();
    expect(await peeked(request, HttpClientResponse.fromWeb(request, new Response("hello world")), 4.5)).toBeUndefined();
  });
});
