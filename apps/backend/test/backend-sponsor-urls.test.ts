// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { validHttpsUrl } from "../src/sponsors/urls.ts";
describe("sponsor programme URLs", () => {
  it("accepts a public https address", () => {
    expect(validHttpsUrl("https://acme.example/sponsor-rules-v1.md")).toBe(true);
    expect(validHttpsUrl("https://1.1.1.1/rules")).toBe(true);
  });
  it("refuses a non-public host a reader cannot open", () => {
    for (const url of ["https://localhost/rules","https://wiki.localhost/rules","https://intranet.local/rules","https://metadata.google.internal/rules","https://nas.home.arpa/rules","https://intranet/rules","https://127.0.0.1/rules","https://10.0.0.5/rules","https://172.16.0.1/rules","https://192.168.1.1/rules","https://169.254.169.254/latest/meta-data","https://[::1]/rules","https://[fd00::1]/rules","https://[fe80::1]/rules"]) {
      expect(validHttpsUrl(url), url).toBe(false);
    }
  });
});
