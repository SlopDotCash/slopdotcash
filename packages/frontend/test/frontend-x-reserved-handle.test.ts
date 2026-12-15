// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { normalizeXInput, xHandle } from "../src/kernels/projectLinks.ts";

describe("normalizeXInput", () => {
  it("refuses an X route or all-numeric name as a handle", () => {
    for (const input of ["home", "@Explore", "settings", "i", "intent", "share", "logout", "tos", "privacy", "about", "account", "flow", "12345", "https://x.com/home", "https://x.com/share", "https://x.com/intent", "https://x.com/12345"]) {
      expect(normalizeXInput(input).ok).toBe(false);
    }
    expect(xHandle("https://x.com/home")).toBeNull();
    expect(xHandle("https://x.com/logout")).toBeNull();
  });

  it("keeps an ordinary handle", () => {
    expect(normalizeXInput("@slopcash")).toEqual({ ok: true, value: "https://x.com/slopcash" });
    expect(normalizeXInput("https://x.com/user_2")).toEqual({ ok: true, value: "https://x.com/user_2" });
    expect(xHandle("https://x.com/slopcash")).toBe("slopcash");
  });
});
