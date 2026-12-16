import { describe, expect, it } from "vitest";
import { requirementsFor } from "../project.ts";

describe("requirementsFor env", () => {
  it("lets the last entry for a name decide pass-through versus explicit value", () => {
    const explicit = requirementsFor([{ env: ["FOO", "FOO=bar", "BAZ"] }], null);
    expect(explicit.envNames).toEqual(["BAZ"]);
    expect(explicit.envValues).toEqual({ FOO: "bar" });
    const passthrough = requirementsFor([{ env: ["FOO=bar", "FOO"] }], null);
    expect(passthrough.envNames).toEqual(["FOO"]);
    expect(passthrough.envValues).toEqual({});
  });
});
