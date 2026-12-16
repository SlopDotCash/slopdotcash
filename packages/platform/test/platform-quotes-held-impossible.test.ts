import { describe, expect, it } from "vitest";
import { held } from "../src/testing/quotes.ts";
describe("quotes held", () => {
  it("an impossible hold waits nothing instead of throwing", async () => {
    await expect(held(new AbortController().signal, -1)).resolves.toBeUndefined();
    await expect(held(new AbortController().signal, Number.NaN)).resolves.toBeUndefined();
    await expect(held(new AbortController().signal, 0)).resolves.toBeUndefined();
  });
});
