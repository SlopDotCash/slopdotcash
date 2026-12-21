// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { xHandle } from "../src/kernels/projectLinks.ts";

describe("x handle host spelling", () => {
  it("reads the handle from a www, mobile or twitter profile address", () => {
    expect(xHandle("https://www.x.com/slopcash")).toBe("slopcash");
    expect(xHandle("https://mobile.twitter.com/slopcash/")).toBe("slopcash");
    expect(xHandle(" https://x.com/slopcash/ ")).toBe("slopcash");
  });

  it("still names no handle for other hosts or paths", () => {
    expect(xHandle("https://example.com/slopcash")).toBeNull();
    expect(xHandle("https://x.com/slopcash/status/1")).toBeNull();
    expect(xHandle(undefined)).toBeNull();
  });
});
