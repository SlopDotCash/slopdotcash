// spec/frontend/walletAttempt.md, "A late wallet reply changes only the slot that still holds its own attempt"
import { describe, expect, it } from "vitest";
import { attemptOfText, clearUnreadableText, readSlotText, textOfAttempt, unreadableSlot, writeSlotText } from "../src/wallets/core/slots.ts";

describe("wallet slot recording spelling", () => {
  it("recovers a padded slot the same as an ordinary one", () => {
    const padded = attemptOfText(' {" attemptId ": " a1 ", "request": " req ", "hash": " h "} ');
    expect(padded).toEqual(attemptOfText('{"attemptId":"a1","request":"req","hash":"h"}'));
    expect(padded.identity).toBe("a1");
    expect(textOfAttempt({ identity: " a1 ", bytesId: " req ", hash: "  ", candidate: " c " })).toBe(textOfAttempt({ identity: "a1", bytesId: "req", hash: "", candidate: "c" }));
    expect(attemptOfText(" raw ").bytesId).toBe("raw");
  });

  it("reads and clears a padded key and still names a slot with no attempt id unreadable", () => {
    const entries = new Map<string, string>();
    const storage = {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => void entries.set(key, value),
      removeItem: (key: string) => void entries.delete(key),
    };
    writeSlotText(storage, " slot ", "raw");
    expect(readSlotText(storage, "slot")).toBe("raw");
    expect(clearUnreadableText(storage, " slot ", "raw")).toBe(true);
    expect(readSlotText(storage, "slot")).toBeNull();
    expect(unreadableSlot({ identity: "  ", bytesId: " req ", hash: "", candidate: "" })).toBe(true);
    expect(unreadableSlot({ identity: " a1 ", bytesId: " req ", hash: "", candidate: "" })).toBe(false);
  });
});
