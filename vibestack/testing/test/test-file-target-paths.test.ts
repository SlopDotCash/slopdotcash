import { describe, expect, it } from "vitest";
import { isTestFile } from "../../util.ts";

describe("isTestFile", () => {
  it("counts each target's test files where that target puts them", () => {
    for (const file of [
      "crates/app/tests/it.rs", "src/foo_test.rs",
      "src/Vault.t.sol",
      "Packages/App/Tests/AppTests/Foo.swift", "FooTests.swift",
      "src/test/Foo.kt", "app/src/androidTest/FooTest.kt",
      "test/foo.test.ts", "tests/test_foo.py",
    ]) expect(isTestFile(file), file).toBe(true);
  });
  it("leaves ordinary sources and drivers out", () => {
    for (const file of ["src/main.rs", "src/Foo.sol", "src/Foo.swift", "src/Foo.kt", "test/drivers/foo.test.ts", "src/foo.py"])
      expect(isTestFile(file), file).toBe(false);
  });
});
