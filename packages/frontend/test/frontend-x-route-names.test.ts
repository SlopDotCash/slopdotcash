// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { normalizeXInput, xHandle } from "../src/kernels/projectLinks.ts";

describe("X route names", () => {
  it("refuses an X app route as a profile handle", () => {
    for (const route of ["home", "explore", "notifications", "messages", "search", "settings", "compose", "login", "signup"]) {
      expect(normalizeXInput(route).ok).toBe(false);
      expect(normalizeXInput(`@${route}`).ok).toBe(false);
      expect(normalizeXInput(`https://x.com/${route}`).ok).toBe(false);
      expect(xHandle(`https://x.com/${route}`)).toBeNull();
    }
    expect(normalizeXInput("Home").ok).toBe(false);
  });
  it("still accepts a real profile handle", () => {
    expect(normalizeXInput("@slopcash")).toEqual({ ok: true, value: "https://x.com/slopcash" });
    expect(xHandle("https://x.com/slopcash")).toBe("slopcash");
  });
});
