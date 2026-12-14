// spec/points/retainedFreshness.md, "The site serves each data file from the live generation, and otherwise from its own release"
import { describe, expect, it } from "vitest";
import { dataResponse } from "../src/publication/liveDataResponse.ts";

describe("live data response", () => {
  it("answers 500 instead of throwing for a status no response can carry", async () => {
    expect(dataResponse("x", Number.NaN, {}).status).toBe(500);
    expect(dataResponse("x", 99, {}).status).toBe(500);
    expect(dataResponse("x", 600, {}).status).toBe(500);
    expect(dataResponse("x", 200.5, {}).status).toBe(500);
    expect(dataResponse("x", 204, {}).status).toBe(204);
    const ok = dataResponse("x", 200, { "content-type": "text/plain" });
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("x");
  });
});
