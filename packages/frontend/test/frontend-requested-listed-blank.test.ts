// spec/frontend/requestedRepos.md, "Story: See requested repos, flag one, renew or withdraw it"
import { describe, expect, it } from "vitest";
import { listedAsName } from "../src/screens/requested/RequestedRepos.tsx";
describe("requested listed blank", () => {
  it("a blank listed-as name reads as not listed yet", () => {
    expect(listedAsName("")).toBeNull();
    expect(listedAsName("   ")).toBeNull();
    expect(listedAsName(null)).toBeNull();
  });
  it("a named listing keeps its name", () => {
    expect(listedAsName("  widget  ")).toBe("widget");
  });
});
