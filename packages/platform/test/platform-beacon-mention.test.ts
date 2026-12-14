// spec/operations/release.md, "Served bytes are verified against the deployment's own source"
import { describe, expect, it } from "vitest";
import { productionBeaconTag, withProductionBeacon } from "../src/config.vibe";

describe("withProductionBeacon", () => {
  it("a page that only mentions the beacon host still gets the beacon", () => {
    const html = "<html><body>analytics via static.cloudflareinsights.com</body></html>";
    expect(withProductionBeacon(html)).toBe(`<html><body>analytics via static.cloudflareinsights.com${productionBeaconTag}</body></html>`);
  });
  it("a page whose only beacon tag is inert still gets the beacon", () => {
    const commented = `<html><body><!-- ${productionBeaconTag} --></body></html>`;
    expect(withProductionBeacon(commented)).toBe(`<html><body><!-- ${productionBeaconTag} -->${productionBeaconTag}</body></html>`);
    const inTextarea = `<html><body><textarea>${productionBeaconTag}</textarea></body></html>`;
    expect(withProductionBeacon(inTextarea)).toBe(`<html><body><textarea>${productionBeaconTag}</textarea>${productionBeaconTag}</body></html>`);
    const inScript = "<html><body><script>const s=`" + productionBeaconTag + "`;</script></body></html>";
    expect(withProductionBeacon(inScript)).toBe(inScript.replace("</body>", `${productionBeaconTag}</body>`));
  });
  it("an upper-case closing body still gets the beacon, and a beaconed page is unchanged", () => {
    expect(withProductionBeacon("<HTML><BODY>hi</BODY></HTML>")).toBe(`<HTML><BODY>hi${productionBeaconTag}</BODY></HTML>`);
    const done = `<html><body>hi${productionBeaconTag}</body></html>`;
    expect(withProductionBeacon(done)).toBe(done);
    expect(withProductionBeacon("<html>no body</html>")).toBeUndefined();
    expect(withProductionBeacon("<body>a</body><body>b</body>")).toBeUndefined();
  });
});
