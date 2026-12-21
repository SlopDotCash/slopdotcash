// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { xHandle, xInputValue } from "../src/kernels/projectLinks.ts";

describe("stored X link", () => {
  it("shows its handle with a trailing slash", () => {
    expect(xHandle("https://x.com/slopcash/")).toBe("slopcash");
    expect(xInputValue("https://x.com/slopcash/")).toBe("@slopcash");
  });
  it("still names no handle for a deeper path", () => {
    expect(xHandle("https://x.com/slopcash/status/1")).toBeNull();
    expect(xHandle("https://x.com/Slop_Cash_1")).toBe("Slop_Cash_1");
  });
});
