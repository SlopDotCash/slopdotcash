// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"
import { describe, expect, it } from "vitest";
import { previewPeopleLink } from "../src/screens/points/People.tsx";
describe("people preview site", () => {
  it("an unreadable preview site offers no people link, not a throw", () => {
    expect(previewPeopleLink("not a site")).toBeNull();
    expect(previewPeopleLink("javascript:alert(1)")).toBeNull();
    expect(previewPeopleLink("")).toBeNull();
  });
  it("a readable preview site still links to its people", () => {
    expect(previewPeopleLink("https://slop.cash/")).toEqual({ href: "https://slop.cash/points#people", label: "slop.cash" });
  });
});
