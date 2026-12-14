// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { normalizeXInput } from "../src/kernels/projectLinks.ts";

describe("frontend X profile link", () => {
  it("an X profile link in its shared form still names its account", () => {
    expect(normalizeXInput("https://x.com/slopcash")).toEqual({ ok: true, value: "https://x.com/slopcash" });
    expect(normalizeXInput("https://x.com/@slopcash")).toEqual({ ok: true, value: "https://x.com/slopcash" });
    expect(normalizeXInput("https://x.com/slopcash?s=20&t=abc")).toEqual({ ok: true, value: "https://x.com/slopcash" });
    expect(normalizeXInput("https://m.x.com/slopcash")).toEqual({ ok: true, value: "https://x.com/slopcash" });
    expect(normalizeXInput("https://x.com/slopcash/status/123").ok).toBe(false);
    expect(normalizeXInput("https://x.com.evil.example/slopcash").ok).toBe(false);
  });
});
