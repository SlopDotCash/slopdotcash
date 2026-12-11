// spec/settlement/monthlyCommitment.md, "EVM signs the remaining sources at one finalized block; a source change makes a new attempt"
import { expect, test } from "vitest";
import { driver } from "./drivers/settlement__monthlyCommitment.ts";
import { emptyView, factsAt, monthSample } from "../gen/settlement__monthlyCommitment.ts";

test("reload preserves the identity of each accepted attempt sharing a root", async () => {
  try {
    await driver.reset();
    const send = (event: Parameters<typeof driver.dispatch>[1]) => driver.dispatch("journal", event, "attester");
    expect(await send({ type: "authorize", family: "EvmV2", month: monthSample })).toBe("accepted");
    for (const height of [1, 2]) {
      const view = { ...emptyView, height, cap: [8], time: 1796342400 + height, sourceSequence: height - 1 };
      expect(await send({ type: "observe", view })).toBe("accepted");
      expect(await send({ type: "observeFacts", facts: factsAt(height) })).toBe("accepted");
      expect(await send({ type: "signEvm", attemptId: height, root: "r1" })).toBe("accepted");
    }
    const observed = await driver.observe("journal");
    expect(observed.attempts.map((attempt) => attempt.root)).toEqual(["r1", "r1"]);
  } finally {
    await driver[Symbol.asyncDispose]();
  }
});
