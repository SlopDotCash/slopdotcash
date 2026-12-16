import { describe, expect, it } from "vitest";
import { refusal } from "../src/worker/html.ts";
describe("refusal status", () => {
  it("an impossible status refuses as a server error", () => {
    expect(refusal(99).status).toBe(500);
    expect(refusal(600).status).toBe(500);
    expect(refusal(Number.NaN).status).toBe(500);
    expect(refusal(404.5).status).toBe(500);
    expect(refusal(99).headers.get("cache-control")).toBe("no-store");
  });
  it("a real status still refuses as itself", () => {
    expect(refusal(404).status).toBe(404);
    expect(refusal(503).status).toBe(503);
  });
});
