// spec/points/retainedFreshness.md, "The site serves each data file from the live generation, and otherwise from its own release"
import { describe, expect, it } from "vitest";
import { dataResponse } from "../src/publication/liveDataResponse.ts";

describe("live data response", () => {
  it("a null-body status carries no body instead of throwing", async () => {
    for (const status of [204, 205, 304]) {
      const response = dataResponse("{}", status, { "content-type": "application/json" });
      expect(response.status).toBe(status);
      expect(await response.text()).toBe("");
    }
  });

  it("an ordinary status keeps its body", async () => {
    const response = dataResponse("{}", 200, { "content-type": "application/json" });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("{}");
  });
});
