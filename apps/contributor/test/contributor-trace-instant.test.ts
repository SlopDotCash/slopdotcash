// spec/contributor/traceServer.md, "A trace doubles accepted work only through its own single opened pull request, finalized by the merge, with a passing structural check"
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { structureOf } from "../src/traces/qualification.vibe";

const citation = `spec/contributor/traceServer.md, "A trace doubles accepted work only through its own single opened pull request, finalized by the merge, with a passing structural check"`;
const run = { provider: "p", model: "m", client: "c", repository: "acme/widget" };
const bytes = (startedAt: string) => new TextEncoder().encode([JSON.stringify({ format: "slop-session-v1", cleaner: "slop-session-cleaner-1", provider: "p", model: "m", client: "c", repository: "acme/widget", startedAt, endedAt: "2026-12-06T11:59:00.000Z", endCommit: "f".repeat(40) }), JSON.stringify({ kind: "assistant" }), JSON.stringify({ kind: "tool_call" })].join("\n"));
const reason = async (startedAt: string) => (await Effect.runPromise(structureOf(bytes(startedAt), run, Date.parse("2026-12-06T12:00:00.000Z")))).reason;

describe("structureOf", () => {
  it(`reads a trace window only from exact UTC instants (${citation})`, async () => {
    assert.deepStrictEqual([await reason("2026-12-06T11:00:00.000Z"), await reason("2026/12/06 11:00:00"), await reason("2026-02-30T11:00:00.000Z"), await reason("Dec 6 2026 11:00 UTC")], ["session_export", "invalid_window", "invalid_window", "invalid_window"]);
  });
});
