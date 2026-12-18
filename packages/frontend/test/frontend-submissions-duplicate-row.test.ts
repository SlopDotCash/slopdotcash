import { describe, expect, it } from "vitest";
import { shownSubmissions } from "../src/screens/security/program/summary.ts";
describe("submissions duplicate row", () => {
  it("a submission named twice shows once", () => {
    const row = { id: "one", state: "draft" };
    expect(shownSubmissions([row, row] as never, null)).toHaveLength(1);
    expect(shownSubmissions([row, { id: "two", state: "draft" }] as never, null)).toHaveLength(2);
  });
});
