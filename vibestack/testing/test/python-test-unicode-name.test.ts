import { describe, expect, it } from "vitest";
import { scanPythonTestDefs } from "../../util.ts";

describe("scanPythonTestDefs", () => {
  it("counts a test whose name has non-ASCII letters", () => {
    const spans = scanPythonTestDefs([
      "def test_café():",
      "    assert True",
      "",
      "async def test_plain():",
      "    assert True",
      "",
      "def helper():",
      "    pass",
    ]);
    expect(spans.map((s) => s.name)).toEqual(["test_café", "test_plain"]);
    expect(spans[0]).toMatchObject({ startLine: 1, endLine: 4 });
  });
});
