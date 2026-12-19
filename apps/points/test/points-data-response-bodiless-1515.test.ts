// spec/points/retainedFreshness.md, "The site serves each data file from the live generation, and otherwise from its own release"
import { describe, expect, test } from "vitest";
import { dataResponse } from "../src/publication/liveDataResponse.ts";

describe("dataResponse", () => {
  test("a bodiless status drops the body instead of throwing", async () => {
    for (const status of [204, 205, 304]) {
      const response = dataResponse("stale", status, {});
      expect(response.status).toBe(status);
      expect(await response.text()).toBe("");
    }
  });

  test("an unusable status is served as a bad gateway instead of throwing", async () => {
    for (const status of [0, 101, 199, 600, Number.NaN]) {
      const response = dataResponse("stale", status, {});
      expect(response.status).toBe(502);
      expect(await response.text()).toBe("stale");
    }
  });

  test("an ordinary status keeps its body and headers", async () => {
    const response = dataResponse("fresh", 200, { "content-type": "application/json" });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(await response.text()).toBe("fresh");
  });
});
