import { describe, expect, it } from "vitest";
import { xHandle, xInputValue } from "../src/kernels/projectLinks.ts";

describe("xHandle", () => {
  it("names the handle of a profile link with a trailing slash", () => {
    expect(xHandle("https://x.com/slopcash/")).toBe("slopcash");
    expect(xInputValue("https://x.com/slopcash/")).toBe("@slopcash");
  });

  it("still refuses a link that is not one profile segment", () => {
    expect(xHandle("https://x.com/slopcash/status")).toBeNull();
    expect(xHandle("https://x.com/slopcash//")).toBeNull();
    expect(xHandle("https://x.com/slopcash")).toBe("slopcash");
  });
});
