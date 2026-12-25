import { describe, expect, it } from "vitest";
import { encodeHeaderValue } from "../src/notify/mime.ts";

describe("mail header padding reading", () => {
  it("reads a padded header value as that value", () => {
    expect(encodeHeaderValue("hello")).toBe("hello");
    expect(encodeHeaderValue("  hello world  ")).toBe("hello world");
    expect(encodeHeaderValue("\t padded subject \n")).toBe("padded subject");
    expect(encodeHeaderValue("   ")).toBe("");
    expect(encodeHeaderValue(" caf\u00e9 ")).toContain("=?UTF-8?B?");
  });
});
