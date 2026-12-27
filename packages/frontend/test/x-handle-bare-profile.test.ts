// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { xHandle, xInputValue } from "../src/kernels/projectLinks.ts";

describe("stored X link handle", () => {
  it("only a bare X profile link shows as its handle", () => {
    expect(xHandle("https://x.com/Slop_Cash_1")).toBe("Slop_Cash_1");
    expect(xHandle("https://x.com/slopcash/")).toBe("slopcash");
    expect(xInputValue("https://x.com/slopcash/")).toBe("@slopcash");
    expect(xHandle("https://x.com/slopcash?s=20")).toBeNull();
    expect(xHandle("https://x.com/slopcash#top")).toBeNull();
    expect(xHandle("https://user:pass@x.com/slopcash")).toBeNull();
    expect(xHandle("https://x.com/slopcash/status/1")).toBeNull();
  });
});
