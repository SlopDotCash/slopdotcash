// spec/fees/runtime.md, "Owner readiness and replacement activation are reviewed Worker configuration bound to the exact fee wallet address"
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { decodeReadiness } from "../src/runtime/config.vibe";

const walletA = "0x1111111111111111111111111111111111111111";
const walletB = "0x2222222222222222222222222222222222222222";

describe("decodeReadiness", () => {
  it("a readiness list naming one network twice is refused", async () => {
    await expect(Effect.runPromise(decodeReadiness({ FEE_READY: `base:${walletA},base:${walletB}` }))).rejects.toThrow();
    await expect(Effect.runPromise(decodeReadiness({ FEE_READY: `base:${walletA}, base:${walletA}` }))).resolves.toMatchObject({ entries: [{ network: "Base", wallet: walletA }] });
  });
  it("distinct networks still decode", async () => {
    const settings = await Effect.runPromise(decodeReadiness({ FEE_READY: `base:${walletA},ethereum:${walletB}` }));
    expect(settings.entries.map((entry) => entry.network)).toEqual(["Base", "Ethereum"]);
  });
});
