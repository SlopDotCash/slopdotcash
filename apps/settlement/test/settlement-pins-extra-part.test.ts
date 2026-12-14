// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"
import { createHash } from "node:crypto";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { webCrypto } from "@repo/platform/crypto";
import { pinsOf } from "../src/vault/pins.vibe";

const partA = "a".repeat(4000);
const partB = "b".repeat(4000);
const joined = partA + partB;
const digest = createHash("sha256").update(joined).digest("hex");
const frame = `pins:v1:2:${joined.length}:${digest}`;

describe("pinsOf", () => {
  it("an unrelated deployment part variable does not void the pin frame", async () => {
    const env = { PAYMENT_DEPLOYMENTS: frame, PAYMENT_DEPLOYMENTS_PART_1: partA, PAYMENT_DEPLOYMENTS_PART_2: partB, PAYMENT_DEPLOYMENTS_PART_BACKUP: "stale" };
    await expect(Effect.runPromise(Effect.provide(pinsOf(env, "PAYMENT_DEPLOYMENTS"), webCrypto))).resolves.toBe(joined);
  });
  it("a missing or extra numbered part is still refused", async () => {
    await expect(Effect.runPromise(Effect.provide(pinsOf({ PAYMENT_DEPLOYMENTS: frame, PAYMENT_DEPLOYMENTS_PART_1: partA }, "PAYMENT_DEPLOYMENTS"), webCrypto))).rejects.toThrow();
    await expect(Effect.runPromise(Effect.provide(pinsOf({ PAYMENT_DEPLOYMENTS: frame, PAYMENT_DEPLOYMENTS_PART_1: partA, PAYMENT_DEPLOYMENTS_PART_2: partB, PAYMENT_DEPLOYMENTS_PART_3: "c" }, "PAYMENT_DEPLOYMENTS"), webCrypto))).rejects.toThrow();
  });
});
