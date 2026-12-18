
import { describe, expect, it } from "vitest";
import { solanaValidator } from "../src/testing/chains/validator.ts";
describe("validator duplicate program", () => {
  it("the same program named twice is refused before startup", async () => {
    const id = "11111111111111111111111111111111";
    await expect(solanaValidator({ programs: [{ id, soPath: "/tmp/a.so" }, { id, soPath: "/tmp/b.so" }] })).rejects.toThrow(RangeError);
    await expect(solanaValidator({ programs: [{ id, soPath: "/tmp/missing-a.so" }] })).rejects.toThrow("fixture file not found");
  });
});
