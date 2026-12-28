// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { describe, expect, it } from "vitest";
import { disputeAddress } from "../src/screens/inbox/disputeAddress.ts";

describe("points dispute address lifetime", () => {
  it("stamps the dispute only onto the page the filing started on (spec/frontend/navigation.md, \"A private read belongs to the current account and navigation lifetime\")", () => {
    expect(disputeAddress("/inbox", { pathname: "/inbox", search: "?points=1", hash: "#top" }, "d1")).toBe("/inbox?pointsDispute=d1#top");
    expect(disputeAddress("/inbox", { pathname: "/projects", search: "?points=1", hash: "" }, "d1")).toBeUndefined();
  });
});
