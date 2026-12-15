import { describe, expect, it } from "vitest";
import { parseInitArgs } from "../../commands.ts";

describe("init --exclude", () => {
  it("refuses an exclude list that names no directory, instead of silently excluding nothing", () => {
    expect(() => parseInitArgs(["--exclude=,,"])).toThrow("init: --exclude requires one or more comma-separated directory names");
    expect(() => parseInitArgs(["--exclude", " , "])).toThrow("init: --exclude requires one or more comma-separated directory names");
    expect(parseInitArgs(["--exclude", "apps, packages"]).options.exclude).toEqual(["apps", "packages"]);
    expect(parseInitArgs([]).options.exclude).toBeUndefined();
  });
});
