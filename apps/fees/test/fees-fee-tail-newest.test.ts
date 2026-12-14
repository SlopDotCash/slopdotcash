import { describe, expect, it } from "vitest";
import { sanitizeFeeTail } from "../src/programs/feeTail.ts";

describe("sanitizeFeeTail", () => {
  it("keeps the newest records and exceptions of a chronological tail frame", () => {
    const logs = Array.from({ length: 150 }, (_, i) => ({ message: [JSON.stringify({ event: "fee_converter_run", network: "base", results: [{ network: "base", status: "ran", claimed: i }] })] }));
    const exceptions = Array.from({ length: 25 }, (_, i) => ({ message: i < 15 ? "boom" : "rate limit hit" }));
    const tail = sanitizeFeeTail({ scriptName: "fees", logs, exceptions, outcome: "ok" }, "fees");
    expect(tail?.records.length).toBe(100);
    expect(tail?.records[0]?.results?.[0]?.claimed).toBe(50);
    expect(tail?.records.at(-1)?.results?.[0]?.claimed).toBe(149);
    expect(tail?.exceptionCategories).toEqual(Array.from({ length: 10 }, () => "rpc-rate-limit"));
  });
});
