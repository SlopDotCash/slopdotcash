import { expect, test } from "bun:test";
import { untilReady, Waiting } from "./shared";

test("a wait that ends after the deadline is not polled until the deadline", async () => {
  let calls = 0;
  const step = async (): Promise<never> => {
    calls += 1;
    throw new Waiting(
      "binding and commit delays end later",
      new Date(Date.now() + 3_600_000),
    );
  };
  await expect(
    untilReady(step, { maxWaitMs: 50, pollMs: 1 }, Date.now() + 50, () => {}),
  ).rejects.toBeInstanceOf(Waiting);
  expect(calls).toBe(1);
});

test("a wait that ends inside the deadline still polls and succeeds", async () => {
  let calls = 0;
  const step = async (): Promise<string> => {
    calls += 1;
    if (calls === 1)
      throw new Waiting("delay ends soon", new Date(Date.now() + 5));
    return "ready";
  };
  await expect(
    untilReady(
      step,
      { maxWaitMs: 1_000, pollMs: 1 },
      Date.now() + 1_000,
      () => {},
    ),
  ).resolves.toBe("ready");
  expect(calls).toBe(2);
});

test("a wait without an end time still polls and succeeds", async () => {
  let calls = 0;
  const step = async (): Promise<string> => {
    calls += 1;
    if (calls === 1) throw new Waiting("not finalized yet");
    return "ready";
  };
  await expect(
    untilReady(
      step,
      { maxWaitMs: 1_000, pollMs: 1 },
      Date.now() + 1_000,
      () => {},
    ),
  ).resolves.toBe("ready");
  expect(calls).toBe(2);
});
