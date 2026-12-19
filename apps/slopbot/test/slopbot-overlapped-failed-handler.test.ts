// spec/slopbot/historyReadAhead.md, "With the copy, pull request evidence is collected a few reads ahead of the in-order reader, which alone decides"
import { describe, expect, it } from "vitest";
import { overlapped } from "./support/overlapped.ts";

describe("overlapped", () => {
  it("does not count a failed request as still in flight for the next one", async () => {
    let fail = true;
    const seen = overlapped(async () => {
      if (fail) throw new Error("boom");
      return new Response("ok");
    }, () => 0);
    await expect(seen.handler(new Request("https://api.github.com/repos/o/r/pulls/7"))).rejects.toThrow("boom");
    fail = false;
    await seen.handler(new Request("https://api.github.com/repos/o/r/pulls/8"));
    expect(seen.peak).toBe(1);
    expect(seen.together).toBe(1);
  });

  it("still records genuinely overlapping requests", async () => {
    const seen = overlapped(async () => new Response("ok"), () => 3);
    await Promise.all([
      seen.handler(new Request("https://api.github.com/repos/o/r/pulls/7")),
      seen.handler(new Request("https://api.github.com/repos/o/r/pulls/8")),
    ]);
    expect(seen.peak).toBe(2);
    expect(seen.together).toBe(2);
  });
});
