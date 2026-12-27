// spec/points/seasons.md, "A season is a span of whole UTC months with a theme and the projects that opted in"
import { describe, expect, test } from "vitest";
import { parseSeasons } from "../src/kernels/seasons.ts";

const fileWith = (id: string) => ({
  schemaVersion: "1",
  seasons: [{ id, theme: "Spring", fromMonth: "2027-01", throughMonth: "2027-03", projects: [{ projectId: "alpha", revision: 1 }] }],
});

describe("parseSeasons season id", () => {
  test("a season id is a canonical slug, with no dangling or doubled hyphen", () => {
    expect(parseSeasons(fileWith("spring-2027"))[0]?.id).toBe("spring-2027");
    expect(parseSeasons(fileWith("s"))[0]?.id).toBe("s");
    expect(() => parseSeasons(fileWith("spring-"))).toThrow(RangeError);
    expect(() => parseSeasons(fileWith("spring--2027"))).toThrow(RangeError);
  });
});
