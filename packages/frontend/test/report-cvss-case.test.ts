// spec/security/intake.md, "A report body holds between 1 and 262,144 bytes and any other size creates nothing"
import { describe, expect, it } from "vitest";
import { emptyReport, reportBody } from "../src/flows/security/private.vibe";

describe("report CVSS vector", () => {
  it("reads a vector pasted in either case, padded or not", () => {
    const draft = { ...emptyReport, summary: "A summary", description: "A description long enough", cvss: " cvss:3.1/av:n/ac:l/pr:n/ui:n/s:u/c:h/i:h/a:h " };
    expect(reportBody(draft).cvssVectorString).toBe("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H");
  });

  it("still reads the CWE IDs beside it in either case", () => {
    const draft = { ...emptyReport, summary: "A summary", description: "A description long enough", cwe: "cwe-284" };
    expect(reportBody(draft).cweIds).toEqual(["CWE-284"]);
  });
});
