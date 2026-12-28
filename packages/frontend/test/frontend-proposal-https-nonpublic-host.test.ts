// spec/backend/projects.md, "An external prize opens through self-service with its rules, its event window and its founder's pledge, before the event starts"
import { describe, expect, it } from "vitest";
import { safeProposalHttpsUrl } from "../src/flows/projects/proposal.ts";

describe("proposal https url", () => {
  it("a prize rules or assignment link on a non-public host is not a public https link", () => {
    for (const url of [
      "https://localhost/rules",
      "https://app.localhost/rules",
      "https://printer.local/rules",
      "https://127.0.0.1/rules",
      "https://10.0.0.5/rules",
      "https://192.168.1.5/rules",
      "https://169.254.169.254/rules",
      "https://[::1]/rules",
      "https://[fe80::1]/rules",
      "https://[fd00::1]/rules",
      "https://[::ffff:127.0.0.1]/rules",
      "https://[64:ff9b::7f00:1]/rules",
      "https://[64:ff9b:1::7f00:1]/rules",
      "https://[2001:db8::1]/rules",
      "https://[fec0::1]/rules",
      "https://example.internal/rules",
    ]) expect(safeProposalHttpsUrl(url), url).toBe(false);
    for (const url of [
      "https://example.com/rules",
      "https://rules.example.com/prize",
      "https://8.8.8.8/rules",
      "https://[2606:4700:4700::1111]/rules",
      "https://[64:ff9b::808:808]/rules",
    ]) expect(safeProposalHttpsUrl(url), url).toBe(true);
  });
});
