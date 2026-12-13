import { describeStoreProperties, type PlainStoreModule } from "../plain-properties.ts";

const isState = (input: unknown): boolean => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const value = input as Record<string, unknown>;
  const proto = value["__proto__"] as Record<string, unknown> | undefined;
  return Object.hasOwn(value, "__proto__") && proto?.x === 1 && value.a === 2 && Object.keys(value).length === 2;
};
const isEvent = (input: unknown): boolean =>
  !!input && typeof input === "object" && (input as Record<string, unknown>).type === "ping";

const store: PlainStoreModule = {
  initial: JSON.parse('{"__proto__":{"x":1},"a":2}') as unknown,
  step: (state: unknown) => state,
  enabled: () => true,
  inv: (state: unknown) => isState(state),
  parseEvent: (input: unknown) => (isEvent(input) ? input : undefined),
  parseState: (input: unknown) => (isState(input) ? input : undefined),
  decodeEvent: (input: unknown) => (isEvent(input) ? { ok: true, value: input } : { ok: false, error: "bad event" }),
  decodeState: (input: unknown) => (isState(input) ? { ok: true, value: input } : { ok: false, error: "bad state" }),
};

describeStoreProperties("plain store with a __proto__ state key", store, {
  runs: 20,
  sampleEvents: [{ type: "ping" }],
});
