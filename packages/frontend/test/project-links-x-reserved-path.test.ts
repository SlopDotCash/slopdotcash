// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { normalizeXInput, xHandle } from "../src/kernels/projectLinks.ts";

describe("project X link", () => {
  it('refuses an X app path as a profile (spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present")', () => {
    for (const input of ["home", "@Explore", "https://x.com/notifications", "x.com/settings/", "https://twitter.com/messages", "https://x.com/help", "@logout", "x.com/about", "@Welcome", "https://x.com/download", "jobs"]) {
      expect(normalizeXInput(input).ok).toBe(false);
    }
    expect(xHandle("https://x.com/home")).toBeNull();
    expect(normalizeXInput("@slopcash")).toEqual({ ok: true, value: "https://x.com/slopcash" });
    expect(xHandle("https://x.com/slopcash")).toBe("slopcash");
  });
});
