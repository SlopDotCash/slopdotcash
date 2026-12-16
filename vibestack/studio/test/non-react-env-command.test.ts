import { describe, expect, it } from "vitest";
import { shouldFetchComponents } from "../src/page/projectView.ts";

const snap = (id: string, script: string) => ({
  project: { id, name: id, root: "/tmp/x" },
  graphs: {},
  app: { script, log: [], buildable: true },
}) as never;

describe("non-React app command detection", () => {
  it("recognises quoted and lowercase env assignments before a native command", () => {
    expect(shouldFetchComponents(snap("a", 'FOO="a b" cargo run'))).toBe(false);
    expect(shouldFetchComponents(snap("b", "pythonpath=src uv run app"))).toBe(false);
    expect(shouldFetchComponents(snap("c", "env FOO=bar forge test"))).toBe(false);
    expect(shouldFetchComponents(snap("d", "dev"))).toBe(true);
  });
});
