// spec/frontend/presentation.md, "Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together"
import { describe, expect, it } from "vitest";
import { journeyOf } from "../src/screens/home/audience.ts";
describe("journey audience recording spelling", () => {
  it("names a padded audience the same as an ordinary one", () => {
    expect(journeyOf(new URL("https://slop.cash/?audience=%20Maintainer%20"))).toBe("Maintainer");
    expect(journeyOf(new URL("https://slop.cash/?audience=MAINTAINER"))).toBe("Maintainer");
    expect(journeyOf(new URL("https://slop.cash/?audience=%20contributor%20"))).toBe("Contributor");
  });
  it("still names an ordinary audience as before", () => {
    expect(journeyOf(new URL("https://slop.cash/?audience=maintainer"))).toBe(journeyOf(new URL("https://slop.cash/?audience=Maintainer")));
    expect(journeyOf(new URL("https://slop.cash/"))).toBe("Contributor");
  });
});
