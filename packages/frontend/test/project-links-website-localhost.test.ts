// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { normalizeWebsiteInput } from "../src/kernels/projectLinks.ts";

describe("normalizeWebsiteInput localhost names", () => {
  it.each(["https://foo.localhost/admin", "foo.localhost", "https://a.b.localhost."])("refuses the loopback website %j like localhost itself", (value) => {
    expect(normalizeWebsiteInput(value).ok).toBe(false);
  });

  it.each([
    ["https://localhost.example.org", "https://localhost.example.org"],
    ["https://example.org/docs", "https://example.org/docs"],
  ])("keeps the public website %j", (value, expected) => {
    expect(normalizeWebsiteInput(value)).toEqual({ ok: true, value: expected });
  });
});
