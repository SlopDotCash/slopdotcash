import { describe, expect, it } from "vitest";
import { missingMobileValues } from "../../vite.ts";

describe("missingMobileValues", () => {
  it("hands Vite each missing host once", () => {
    expect(missingMobileValues([], [".local", ".local", "phone.local"])).toEqual([".local", "phone.local"]);
  });
  it("still skips what is already configured", () => {
    expect(missingMobileValues([".local"], [".local", "phone.local"])).toEqual(["phone.local"]);
  });
});
