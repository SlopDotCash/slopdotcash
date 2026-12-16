// spec/frontend/walletAttempt.md, "A wallet prompt starts only after storage creates an empty slot"
import { describe, expect, it } from "vitest";
import { slotWritable } from "../src/wallets/core/slots.ts";

function storageOf(initial: ReadonlyArray<readonly [string, string]>) {
  const values = new Map<string, string>(initial);
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

describe("slotWritable probe", () => {
  it('leaves storage as it found it, including a value already at the probe key (spec/frontend/walletAttempt.md, "A wallet prompt starts only after storage creates an empty slot")', () => {
    const storage = storageOf([
      ["slop:wallet-attempt:probe", "keep-me"],
      ["slop:wallet-attempt:other", "untouched"],
    ]);
    expect(slotWritable(storage)).toBe(true);
    expect([...storage.values]).toEqual([
      ["slop:wallet-attempt:probe", "keep-me"],
      ["slop:wallet-attempt:other", "untouched"],
    ]);
  });

  it("leaves no probe behind when the key was empty", () => {
    const storage = storageOf([]);
    expect(slotWritable(storage)).toBe(true);
    expect(storage.values.size).toBe(0);
  });

  it("is false without storage or when a write is refused", () => {
    expect(slotWritable(undefined)).toBe(false);
    const refused = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => undefined,
    };
    expect(slotWritable(refused)).toBe(false);
  });
});
