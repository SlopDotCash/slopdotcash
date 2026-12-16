import { describe, expect, it } from "vitest";
import { reviewIdentityOf } from "../src/kernels/acceptedWork.ts";

describe("reviewIdentityOf", () => {
  it("keeps reviews from different repositories apart when the repository lookup names nothing", () => {
    const blank = () => "";
    const spaces = () => "   ";
    expect(reviewIdentityOf("https://github.com/alpha/one/pull/12#pullrequestreview-34", blank)).toBe("alpha/one/pull/12");
    expect(reviewIdentityOf("https://github.com/beta/two/pull/12#pullrequestreview-34", spaces)).toBe("beta/two/pull/12");
  });
});
