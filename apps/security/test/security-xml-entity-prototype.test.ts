// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { xmlAttributeRuleText } from "../src/scanner/inspect/rules.ts";

describe("xmlAttributeRuleText prototype-entity guard", () => {
  it("leaves an unknown __proto__ entity untouched instead of expanding Object.prototype", () => {
    const input = `<Project><Exec Command="&__proto__;" /></Project>`;
    const { text } = xmlAttributeRuleText(input, true);
    expect(text).not.toContain("[object Object]");
    expect(text).toContain("&__proto__;");
  });

  it("leaves an unknown constructor entity untouched instead of expanding the Object constructor", () => {
    const input = `<Project><Exec Command="&constructor;" /></Project>`;
    const { text } = xmlAttributeRuleText(input, true);
    expect(text).not.toContain("function Object()");
    expect(text).toContain("&constructor;");
  });

  it("still decodes the five named entities", () => {
    const input = `<Project><Exec Command="a &amp; b &lt;c&gt; &quot;q&quot; &apos;p&apos;" /></Project>`;
    expect(xmlAttributeRuleText(input, true).text).toContain(`a & b <c> "q" 'p'`);
  });
});
