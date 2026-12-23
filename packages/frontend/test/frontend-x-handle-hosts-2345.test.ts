// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { xHandle, xInputValue } from "../src/kernels/projectLinks.ts";
describe("X link recorded on a sister host or with a trailing slash", () => {
  it("still names its handle", () => {
    expect(xHandle("https://www.x.com/slopcash/")).toBe("slopcash");
    expect(xHandle("https://twitter.com/slopcash")).toBe("slopcash");
    expect(xHandle("https://mobile.twitter.com/slopcash/")).toBe("slopcash");
    expect(xHandle("http://x.com/slopcash")).toBe("slopcash");
    expect(xHandle("https://x.com/@slopcash")).toBe("slopcash");
    expect(xInputValue("https://www.x.com/slopcash/")).toBe("@slopcash");
  });
  it("reads an ordinary link as before and still names nothing else", () => {
    expect(xHandle("https://x.com/slopcash")).toBe("slopcash");
    expect(xHandle("https://example.com/slopcash")).toBeNull();
    expect(xHandle("https://x.com/slopcash/status/1")).toBeNull();
    expect(xHandle("https://x.com/thishandleiswaytoolong")).toBeNull();
    expect(xHandle("https://x.com/")).toBeNull();
    expect(xHandle(undefined)).toBeNull();
  });
});
