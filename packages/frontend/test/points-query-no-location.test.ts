// spec/frontend/navigation.md, "The browser remembers its requested page independently of authentication"
import { describe, expect, it } from "vitest";
import { writeQuery } from "../src/screens/points/query.ts";

describe("points query without a browser address", () => {
  it("writing the query is a no-op instead of throwing where there is no location", () => {
    expect(() => writeQuery({ page: "2" })).not.toThrow();
  });
});
