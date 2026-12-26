// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { checkText, xmlAttributeRuleText } from "../src/scanner/inspect/rules.ts";

describe("xmlAttributeRuleText literal tab normalization", () => {
  it("reads a literal tab in an attribute value as the space an XML parser delivers", () => {
    const input = `<Project><Exec Command="security\tfind-generic-password -s x" /></Project>`;
    const { text, origin } = xmlAttributeRuleText(input, true);
    expect(text).toContain(`Command="security find-generic-password -s x"`);
    const findings = checkText("a.csproj", text, ["installScripts", "source"], input, origin);
    expect(findings.map((finding) => finding.summary)).toContain(
      "Reads a stored credential, key or password store",
    );
  });

  it("keeps a character-reference tab as a tab, as XML normalization requires", () => {
    const input = `<Project><Exec Command="security&#9;find-generic-password" /></Project>`;
    expect(xmlAttributeRuleText(input, true).text).toContain("security\tfind-generic-password");
  });

  it("still reads literal CR and LF in an attribute value as spaces", () => {
    const input = `<Project><Exec Command="a\rb\nc" /></Project>`;
    expect(xmlAttributeRuleText(input, true).text).toContain(`Command="a b c"`);
  });

  it("leaves tabs outside attribute values untouched", () => {
    const input = `<Project>\n\t<Exec\tCommand="echo hi" />\n</Project>`;
    expect(xmlAttributeRuleText(input, true).text).toBe(input);
  });
});
