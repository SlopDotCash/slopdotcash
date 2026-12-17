import { describe, expect, it } from "vitest";
import { validGithubId } from "../src/fixPools/types.ts";
describe("github id bound", () => {
  it("an id past the unsigned 64-bit range is not valid", () => {
    expect(validGithubId("18446744073709551615")).toBe(true);
    expect(validGithubId("18446744073709551616")).toBe(false);
    expect(validGithubId("1")).toBe(true);
    expect(validGithubId("0")).toBe(false);
  });
});
