// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { xmlAttributeRuleText } from "../src/scanner/inspect/rules.ts";

describe("xmlAttributeRuleText attribute whitespace", () => {
  it("normalizes a literal tab and a CRLF pair to one space each", () => {
    const input = `<Project><Exec Command="curl\thttps://example.invalid/x" /></Project>`;
    expect(xmlAttributeRuleText(input, true).text).toContain(`Command="curl https://example.invalid/x"`);
    const crlf = `<Project><Exec Command="curl\r\nhttps://example.invalid/x" /></Project>`;
    expect(xmlAttributeRuleText(crlf, true).text).toContain(`Command="curl https://example.invalid/x"`);
  });

  it("keeps a tab written as a character reference", () => {
    const input = `<Project><Exec Command="curl&#9;https://example.invalid/x" /></Project>`;
    expect(xmlAttributeRuleText(input, true).text).toContain("curl\thttps://example.invalid/x");
  });
});
