// spec/security/intake.md, "Only verified exact object bytes permit an atomic case and Inbox receipt"
import { describe, expect, it } from "vitest";
import { analysisOf } from "../src/forwarding/analysis.vibe";
import { parseReport } from "../src/intake/report.vibe";

const citation = 'spec/security/intake.md, "Only verified exact object bytes permit an atomic case and Inbox receipt"';
const critical3 = "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H";

function reportWith(vector: string) {
  return parseReport({
    summary: "Forged session opens the admin panel",
    description: "A forged session cookie opens the admin panel without a password.",
    cvssVectorString: vector,
  });
}

describe("CVSS vector strings in security reports", () => {
  it(`accepts the metric forms each CVSS version defines (${citation})`, () => {
    for (const vector of [
      critical3,
      "CVSS:3.0/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H",
      `${critical3}/E:H/RL:O/RC:C/CR:H/IR:M/AR:L/MAV:A/MAC:H/MPR:L/MUI:R/MS:C/MC:L/MI:N/MA:H`,
      "CVSS:3.1/C:H/I:H/A:H/S:U/UI:N/PR:N/AC:L/AV:N",
      "CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:H/SI:H/SA:H",
      "CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:H/SI:S/SA:S",
      "CVSS:4.0/AV:N/AC:L/AT:P/PR:L/UI:P/VC:L/VI:L/VA:N/SC:L/SI:N/SA:N/E:A/CR:H/IR:M/AR:L/MAV:A/MAC:H/MAT:P/MPR:H/MUI:A/MVC:L/MVI:N/MVA:N/MSC:N/MSI:S/MSA:S/S:P/AU:Y/R:A/V:C/RE:L/U:Red",
      "CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:H/SI:H/SA:H/U:Clear",
    ]) {
      expect(reportWith(vector).kind, vector).toBe("report");
    }
  });

  it(`refuses a vector that repeats a metric, invents one, or omits a Base metric (${citation})`, () => {
    for (const vector of [
      `${critical3}/AV:P/AC:H/PR:H/UI:R/C:N/I:N/A:N`,
      `${critical3}/AV:N`,
      `${critical3}/XX:Z`,
      `${critical3}/constructor:X`,
      `${critical3}/E:H:X`,
      "CVSS:3.1/AV:Z/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H",
      "CVSS:3.1/AV:N/AC:L",
      "CVSS:3.1/AV:N",
      "CVSS:4.0/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H",
      "CVSS:3.1/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:H/SI:H/SA:H",
      `${critical3}/E:A`,
      "CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:H/SI:H/SA:H/E:H",
      "CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:H/SI:H/SA:H/U:R",
    ]) {
      expect(reportWith(vector), vector).toEqual({ kind: "refused", refusal: "vector" });
    }
  });

  it(`requires the CVSS 4.0 order but still accepts reordered CVSS 3.1 (${citation})`, () => {
    const base4 = "AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:H/SI:H/SA:H";
    expect(reportWith(`CVSS:4.0/${base4}/U:Clear`).kind).toBe("report");
    for (const vector of [
      `CVSS:4.0/${base4.split("/").reverse().join("/")}`,
      `CVSS:4.0/U:Clear/${base4}`,
      `CVSS:4.0/${base4}/U:Clear/E:P`,
    ]) {
      expect(reportWith(vector)).toEqual({ kind: "refused", refusal: "vector" });
    }
    expect(reportWith(`CVSS:3.1/${critical3.split("/").slice(1).reverse().join("/")}`).kind).toBe("report");
  });

  it(`does not let a repeated metric talk a critical advisory down (${citation})`, () => {
    expect(analysisOf({ severity: null, cvss: critical3 })).toEqual({
      severityHint: "critical",
      lossHint: "possible",
      priority: "urgent",
    });
    expect(
      analysisOf({ severity: "critical", cvss: `${critical3}/AV:P/AC:H/PR:H/UI:R/C:N/I:N/A:N` }),
    ).toEqual({ severityHint: "critical", lossHint: "possible", priority: "urgent" });
    expect(analysisOf({ severity: null, cvss: `${critical3}/XX:Z` })).toEqual({
      severityHint: "unknown",
      lossHint: "unknown",
      priority: "normal",
    });
    expect(analysisOf({ severity: null, cvss: `${critical3}/E:H/RL:O/RC:C` })).toEqual({
      severityHint: "critical",
      lossHint: "possible",
      priority: "urgent",
    });
  });
});
