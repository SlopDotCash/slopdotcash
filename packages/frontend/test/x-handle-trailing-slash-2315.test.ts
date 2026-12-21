// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { xHandle, xInputValue } from "../src/kernels/projectLinks.ts";

describe("stored X link handle", () => {
  it("shows the handle of a link with a trailing slash", () => {
    expect(xHandle("https://x.com/slopcash/")).toBe("slopcash");
    expect(xInputValue("https://x.com/Slop_Cash_1/")).toBe("@Slop_Cash_1");
  });

  it("still shows an ordinary handle and none for a post link", () => {
    expect(xHandle("https://x.com/Slop_Cash_1")).toBe("Slop_Cash_1");
    expect(xHandle("https://x.com/slopcash/status/1")).toBeNull();
    expect(xHandle(undefined)).toBeNull();
    expect(xInputValue(undefined)).toBe("");
  });
});
