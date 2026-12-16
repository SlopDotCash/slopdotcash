import { describe, expect, it } from "vitest";
import { inferServiceFromHost } from "../registry.ts";

describe("inferServiceFromHost", () => {
  it("a host that only ends in googleapis.com is not a Google Maps host", () => {
    expect(inferServiceFromHost("evilgoogleapis.com", "/maps", [])).toBe("evilgoogleapis");
    expect(inferServiceFromHost("maps.googleapis.com", "/maps", [])).toBe("google-maps");
    expect(inferServiceFromHost("storage.googleapis.com", "/maps", [])).toBe("google-maps");
  });
});
