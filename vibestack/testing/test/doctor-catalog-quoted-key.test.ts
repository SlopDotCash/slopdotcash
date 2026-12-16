import { describe, expect, it } from "vitest";
import { catalogs } from "../../doctor.ts";

describe("catalogs", () => {
  it("a quoted catalog key in pnpm-workspace.yaml still names the catalog", () => {
    expect(catalogs('"catalog":\n  tailwindcss: ^3.0.0\n').get("")?.get("tailwindcss")).toBe("^3.0.0");
    expect(catalogs("'catalogs':\n  react18:\n    react: ^18.0.0\n").get("react18")?.get("react")).toBe("^18.0.0");
    expect(catalogs("catalog:\n  tailwindcss: ^4.0.0\n").get("")?.get("tailwindcss")).toBe("^4.0.0");
  });
});
