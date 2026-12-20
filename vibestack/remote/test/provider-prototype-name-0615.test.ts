import { describe, expect, it } from "vitest";
import { providerFor } from "../provider.ts";

describe("choosing a remote provider", () => {
  it("refuses a provider name that only exists on Object.prototype", () => {
    const machine = { providers: {} } as never;
    expect(() => providerFor(machine, { provider: "toString" } as never)).toThrow("no remote provider is configured");
    expect(() => providerFor(machine, { provider: "constructor" } as never)).toThrow("no remote provider is configured");
  });
});
