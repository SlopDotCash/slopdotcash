// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { depositedKey, depositedOf, keepDeposited, type MarkerStorage } from "../src/wallets/fee/feeCalls.ts";

const item = `0x${"a".repeat(64)}`;
const hash = `0x${"b".repeat(64)}`;

function storageOf(): MarkerStorage {
  const entries = new Map<string, string>();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value); },
  };
}

describe("deposited marker recording spelling", () => {
  it("reads back a marker kept for a padded item the same as an ordinary one", () => {
    const storage = storageOf();
    keepDeposited(storage, item, { hash, network: "base", at: 1 });
    expect(depositedOf(storage, ` ${item.toUpperCase()} `)).toEqual({ hash, network: "base", at: 1 });
    expect(depositedOf(storage, item)).toEqual({ hash, network: "base", at: 1 });
  });

  it("reads back a marker with a padded hash and network trimmed", () => {
    const storage = storageOf();
    storage.setItem(depositedKey(item), JSON.stringify({ hash: ` ${hash} `, network: " base ", at: 1 }));
    expect(depositedOf(storage, item)).toEqual({ hash, network: "base", at: 1 });
  });

  it("still reads a marker whose hash is not a hash as none", () => {
    const storage = storageOf();
    storage.setItem(depositedKey(item), JSON.stringify({ hash: " not-a-hash ", network: "base", at: 1 }));
    expect(depositedOf(storage, item)).toBeUndefined();
  });
});
