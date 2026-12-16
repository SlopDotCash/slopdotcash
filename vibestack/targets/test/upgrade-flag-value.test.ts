import { describe, expect, it } from "vitest";
import { parseUpgradeArgs } from "../../commands.ts";

describe("upgrade flag values", () => {
  it("does not swallow the next flag as a --from path or --from-version value", () => {
    expect(() => parseUpgradeArgs(["--from", "--force"])).toThrow("--from requires a path");
    expect(() => parseUpgradeArgs(["--from-version", "--dry-run"])).toThrow("--from-version requires a version");
  });

  it("still reads real values, including a dash path in equals form", () => {
    expect(parseUpgradeArgs(["--from", "../release", "--force"])).toMatchObject({ from: "../release", force: true });
    expect(parseUpgradeArgs(["--from=-release"])).toMatchObject({ from: "-release" });
    expect(parseUpgradeArgs(["--from-version", "1.2.3"])).toMatchObject({ fromVersion: "1.2.3" });
  });
});
