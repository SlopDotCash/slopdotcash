import { describeStoreProperties } from "../plain-properties.ts";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parseState(input: unknown) {
  if (!isRecord(input) || Object.keys(input).join() !== "counts" || !isRecord(input.counts)) return undefined;
  const entries = Object.entries(input.counts);
  if (!entries.every(([, value]) => Number.isSafeInteger(value))) return undefined;
  return { counts: new Map(entries) };
}

function parseEvent(input: unknown) {
  return isRecord(input) && Object.keys(input).join() === "type" && input.type === "noop" ? { type: "noop" } : undefined;
}

describeStoreProperties(
  "a plain store whose map holds a __proto__ key",
  {
    initial: { counts: new Map([["__proto__", 1], ["a", 2]]) },
    enabled: () => true,
    step: (state: unknown) => state,
    inv: () => true,
    parseState,
    parseEvent,
    decodeState: (input: unknown) => {
      const parsed = parseState(input);
      return parsed ? { ok: true as const, value: parsed } : { ok: false as const, error: "not a state" };
    },
    decodeEvent: (input: unknown) => {
      const parsed = parseEvent(input);
      return parsed ? { ok: true as const, value: parsed } : { ok: false as const, error: "not an event" };
    },
  },
  { runs: 5, sampleEvents: [{ type: "noop" }] },
);
