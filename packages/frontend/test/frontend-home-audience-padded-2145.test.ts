// spec/frontend/presentation.md, "Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together"
import { describe, expect, it } from "vitest";
import { journeyAddress, journeyOf } from "../src/screens/home/audience.ts";

describe("home audience recording spelling", () => {
  it("sets a padded audience the same as an ordinary one", () => {
    expect(journeyOf(new URL("https://slop.cash/?audience=%20Maintainer%20"))).toBe("Maintainer");
    expect(journeyOf(new URL("https://slop.cash/?audience=&audience=maintainer"))).toBe("Maintainer");
    expect(journeyOf(new URL("https://slop.cash/?audience=contributor"))).toBe("Contributor");
    const address = new URL("https://slop.cash/?audience=contributor&audience=contributor");
    expect(journeyAddress(address, " Maintainer " as never).searchParams.getAll("audience")).toEqual(journeyAddress(address, "Maintainer").searchParams.getAll("audience"));
    expect(journeyOf(journeyAddress(address, " Maintainer " as never))).toBe("Maintainer");
  });

  it("still shows the contributor journey for an unknown audience", () => {
    expect(journeyOf(new URL("https://slop.cash/?audience=%20bogus%20"))).toBe("Contributor");
    expect(journeyOf(new URL("https://slop.cash/"))).toBe("Contributor");
  });
});
