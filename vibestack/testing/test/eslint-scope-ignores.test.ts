import { describe, expect, it } from "vitest";
import { scopeEntries } from "../../eslint.ts";

describe("scopeEntries ignores", () => {
  it("keeps the entry's own ignores beside the scoping ignores", () => {
    const [entry] = scopeEntries(
      [{ files: ["**/*.tsx"], ignores: ["generated/**"], rules: {} }],
      ["**/*.tsx"],
      { ignores: ["vendor/**"] },
    );
    expect(entry!.ignores).toEqual(["generated/**", "vendor/**"]);
  });
  it("leaves an entry without ignores untouched", () => {
    const [entry] = scopeEntries([{ files: ["**/*.ts"], rules: {} }], ["**/*.ts"]);
    expect(entry!.ignores).toBeUndefined();
  });
});
