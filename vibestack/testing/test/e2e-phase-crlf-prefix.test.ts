import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";

describe("run-e2e-phase output prefixing", () => {
  it("prefixes CRLF lines without carrying the carriage return into the log", async () => {
    const mod = (await import("../../../scripts/run-e2e-phase.mjs" as string)) as any;
    const stream = new EventEmitter() as any;
    stream.setEncoding = () => {};
    let out = "";
    mod.prefixLines(stream, "phase", { write: (s: string) => { out += s; } });
    // A CRLF split across chunks, then a final unterminated CRLF-style line.
    stream.emit("data", "first\r\nsecond\r");
    stream.emit("data", "\nthird\r\nlast\r");
    stream.emit("end");
    expect(out).toBe("[phase] first\n[phase] second\n[phase] third\n[phase] last\n");
  });
});
