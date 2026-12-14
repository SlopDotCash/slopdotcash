// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { HttpClientRequest } from "effect/http";
import { describe, expect, it } from "vitest";
import { replayed } from "../src/ingestion/replayed.ts";

describe("replayed response", () => {
  it("answers 500 instead of throwing for a status no response can carry", () => {
    const request = HttpClientRequest.get("https://example.invalid/page");
    const bytes = new TextEncoder().encode("x");
    expect(replayed(request, Number.NaN, {}, bytes).status).toBe(500);
    expect(replayed(request, 99, {}, bytes).status).toBe(500);
    expect(replayed(request, 600, {}, bytes).status).toBe(500);
    expect(replayed(request, 200.5, {}, bytes).status).toBe(500);
    expect(replayed(request, 204, {}, bytes).status).toBe(204);
    expect(replayed(request, 200, {}, bytes).status).toBe(200);
  });
});
