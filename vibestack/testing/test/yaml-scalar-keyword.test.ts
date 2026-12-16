import { describe, expect, it } from "vitest";
import { formatYamlScalar } from "../../upgrade.ts";

describe("formatYamlScalar", () => {
  it("a YAML pin value that reads as a keyword or number is quoted", () => {
    expect(formatYamlScalar("true")).toBe('"true"');
    expect(formatYamlScalar("null")).toBe('"null"');
    expect(formatYamlScalar("1.0")).toBe('"1.0"');
    expect(formatYamlScalar("")).toBe('""');
    expect(formatYamlScalar("^1.2.3")).toBe("^1.2.3");
    expect(formatYamlScalar("latest")).toBe("latest");
  });
});
