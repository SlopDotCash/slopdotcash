// spec/frontend/presentation.md, "Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together"
import { describe, expect, it } from "vitest";
import { journeyAddress, journeyOf } from "../src/screens/home/audience.ts";

describe("audience recorded padded or in another case", () => {
  it("still sets the home journey", () => {
    expect(journeyOf(new URL("https://slop.cash/? Audience = Maintainer "))).toBe("Maintainer");
    expect(journeyOf(new URL("https://slop.cash/?audience=maintainer"))).toBe("Maintainer");
    expect(journeyOf(new URL("https://slop.cash/?audience= "))).toBe("Contributor");
  });

  it("switching removes every recorded spelling", () => {
    const next = journeyAddress(new URL("https://slop.cash/? Audience =maintainer&ok=1#top"), "Contributor");
    expect([...next.searchParams.keys()]).toEqual(["ok"]);
    expect(next.hash).toBe("#top");
    const back = journeyAddress(next, "Maintainer");
    expect(back.searchParams.get("audience")).toBe("maintainer");
  });
});
