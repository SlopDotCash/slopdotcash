// spec/frontend/projectLinks.md, "Story: See where a project's money and links live"
import { describe, expect, it } from "vitest";
import { normalizeXInput } from "../src/kernels/projectLinks.ts";

const citation = 'spec/frontend/projectLinks.md, "Story: See where a project's money and links live"';

describe("project X link app routes", () => {
  it(`refuses X app routes as profile links (${citation})`, () => {
    for (const input of [
      "https://x.com/home",
      "https://x.com/explore",
      "https://x.com/notifications",
      "https://x.com/messages",
      "https://x.com/search",
      "https://x.com/settings",
      "https://x.com/i",
      "x.com/Home",
      "@home",
      "explore",
    ]) {
      expect(normalizeXInput(input).ok, input).toBe(false);
    }
  });

  it(`still accepts a real profile (${citation})`, () => {
    expect(normalizeXInput("https://x.com/slopdotcash").ok).toBe(true);
    expect(normalizeXInput("@slopdotcash").ok).toBe(true);
  });
});
