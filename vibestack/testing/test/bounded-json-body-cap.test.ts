import { describe, expect, it } from "vitest";
import { boundedJsonBody } from "../../alchemy.ts";

const request = (body: string) => new Request("http://localhost/", { method: "POST", body });

describe("boundedJsonBody", () => {
  it("falls back to the default cap when the cap is not finite", async () => {
    const big = JSON.stringify({ pad: "x".repeat(70 * 1024) });
    expect(await boundedJsonBody(request(big), Number.NaN)).toMatchObject({ ok: false, status: 413 });
    expect(await boundedJsonBody(request(big), Number.POSITIVE_INFINITY)).toMatchObject({ ok: false, status: 413 });
    expect(await boundedJsonBody(request('{"a":1}'), Number.NaN)).toEqual({ ok: true, value: { a: 1 } });
    expect(await boundedJsonBody(request('{"a":1}'), 4)).toMatchObject({ ok: false, status: 413 });
  });
});
