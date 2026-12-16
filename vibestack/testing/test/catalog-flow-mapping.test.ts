import { describe, expect, it } from "vitest";
import { catalogs } from "../../doctor.ts";

describe("catalogs", () => {
  it("reads a catalog written as a flow mapping", () => {
    expect(catalogs('catalog: { tailwindcss: ^3.0.0, react: "^18.0.0" }\n').get("")?.get("tailwindcss")).toBe("^3.0.0");
    const named = catalogs("catalogs: { default: { tailwindcss: ^3.0.0 }, react18: { react: ^18.0.0 } }\n");
    expect(named.get("")?.get("tailwindcss")).toBe("^3.0.0");
    expect(named.get("react18")?.get("react")).toBe("^18.0.0");
    expect(catalogs("catalog:\n  tailwindcss: ^4.0.0\n").get("")?.get("tailwindcss")).toBe("^4.0.0");
  });
});
