// spec/operations/release.md, "Served bytes are verified against the deployment's own source"
import { describe, expect, it } from "vitest";
import { productionBeaconTag, withProductionBeacon } from "../src/config.vibe";

describe("withProductionBeacon", () => {
  it("a page that only mentions the beacon host still gets the beacon", () => {
    const html = "<html><body>analytics via static.cloudflareinsights.com</body></html>";
    expect(withProductionBeacon(html)).toBe(`<html><body>analytics via static.cloudflareinsights.com${productionBeaconTag}</body></html>`);
  });
  it("an upper-case closing body still gets the beacon, and a beaconed page is unchanged", () => {
    expect(withProductionBeacon("<HTML><BODY>hi</BODY></HTML>")).toBe(`<HTML><BODY>hi${productionBeaconTag}</BODY></HTML>`);
    const done = `<html><body>hi${productionBeaconTag}</body></html>`;
    expect(withProductionBeacon(done)).toBe(done);
    expect(withProductionBeacon("<html>no body</html>")).toBeUndefined();
    expect(withProductionBeacon("<body>a</body><body>b</body>")).toBeUndefined();
  });
});
