import { describe, expect, it } from "vitest";
import { bearerToken } from "../server.ts";

describe("bearerToken header case", () => {
  it("reads the Authorization header in any case", () => {
    expect(bearerToken({ Authorization: "Bearer abc" })).toBe("abc");
    expect(bearerToken({ authorization: "Bearer abc" })).toBe("abc");
    expect(bearerToken({ "x-other": "Bearer abc" })).toBeUndefined();
  });
});
