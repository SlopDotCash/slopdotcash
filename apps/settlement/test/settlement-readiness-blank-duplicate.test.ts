// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { readinessOptionsOf } from "../src/programs/readiness.vibe";

describe("readinessOptionsOf", () => {
  it("a blank or padded registry or config value and a repeated required network are refused", async () => {
    await expect(Effect.runPromise(readinessOptionsOf(["--registry", ""]))).rejects.toThrow();
    await expect(Effect.runPromise(readinessOptionsOf(["--registry", "  "]))).rejects.toThrow();
    await expect(Effect.runPromise(readinessOptionsOf(["--registry", "r.json", "--config", ""]))).rejects.toThrow();
    await expect(Effect.runPromise(readinessOptionsOf(["--registry", " --probe"]))).rejects.toThrow();
    await expect(Effect.runPromise(readinessOptionsOf(["--registry", "  r.json  "]))).rejects.toThrow();
    await expect(Effect.runPromise(readinessOptionsOf(["--registry", "r.json", "--config", " --probe"]))).rejects.toThrow();
    await expect(Effect.runPromise(readinessOptionsOf(["--registry", "r.json", "--probe", "--require", "base-mainnet", "--require", "base-mainnet"]))).rejects.toThrow();
  });
  it("still reads a named registry with distinct required networks", async () => {
    const options = await Effect.runPromise(readinessOptionsOf(["--registry", "r.json", "--probe", "--require", "base-mainnet"]));
    expect(options.registry).toBe("r.json");
    expect(options.required).toEqual(["base-mainnet"]);
  });
});
