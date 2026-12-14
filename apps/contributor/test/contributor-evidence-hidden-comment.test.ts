// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { trustedArtifacts, visibleEvidenceText } from "../src/artifacts/policy.ts";

const attachment = "https://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc";
const citation = 'spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"';

describe("evidence hidden in an HTML comment", () => {
  it(`does not count an artifact link only inside a comment (${citation})`, () => {
    const body = `<!-- evidence-row:backend-logs -->\n<!-- [Backend logs](${attachment}) -->`;
    expect(trustedArtifacts(body, ["acme/widget"])).toEqual([]);
    expect(trustedArtifacts("<!-- evidence-row:backend-logs -->\n<!--\n```\n[Backend logs](" + attachment + ")\n```\n-->", ["acme/widget"])).toEqual([]);
  });

  it(`keeps the evidence-row marker and counts a visible link (${citation})`, () => {
    const body = `<!-- evidence-row:backend-logs -->\n[Backend logs](${attachment})`;
    expect(visibleEvidenceText(body)).toContain("<!-- evidence-row:backend-logs -->");
    expect(trustedArtifacts(body, ["acme/widget"])).toHaveLength(1);
  });

  it(`does not hide a comment inside fenced code (${citation})`, () => {
    const body = "```\n<!-- [Backend logs](" + attachment + ") -->\n```";
    expect(visibleEvidenceText(body)).toContain(attachment);
    expect(trustedArtifacts(body, ["acme/widget"])).toHaveLength(1);
  });

  it(`does not count a reference definition hidden in a comment (${citation})`, () => {
    const body = `<!-- evidence-row:backend-logs -->\n[Backend logs][logs]\n<!-- [logs]: ${attachment} -->`;
    expect(trustedArtifacts(body, ["acme/widget"])).toEqual([]);
    expect(trustedArtifacts("<!-- evidence-row:backend-logs -->\n<!--\n```\n[Backend logs](" + attachment + ")\n```\n-->", ["acme/widget"])).toEqual([]);
  });
});
