// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
const namePattern = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/u;
const stateFields: ReadonlyArray<string> = ["phase", "_tag", "tag", "kind", "status"];
const messageFields: ReadonlyArray<string> = ["reason", "message", "issue"];

function field(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined;
  try {
    return Reflect.get(value, key);
  } catch {
    return undefined;
  }
}

function named(value: unknown): string | undefined {
  return typeof value === "string" && namePattern.test(value) ? value : undefined;
}

function stateOf(state: unknown): string {
  return named(state) ?? stateFields.map((key) => named(field(state, key))).find((name) => name !== undefined) ?? "unnamed";
}

/** @throws {never} */
export function stepRefusal(error: unknown): string | undefined {
  const event = named(field(field(error, "event"), "type"));
  const state = field(error, "state");
  if (event === undefined || state === undefined || state === null) return undefined;
  return `event ${event} in state ${stateOf(state)}`;
}

/** @throws {never} */
export function refusalDuring(error: unknown, stage: string): string | undefined {
  const refusal = stepRefusal(error);
  return refusal === undefined ? undefined : `${named(field(error, "_tag")) ?? "Rejected"} during ${stage} (${refusal})`;
}

/** @throws {never} */
export function failureText(error: unknown, fields: ReadonlyArray<string> = messageFields): string {
  for (const key of fields) {
    const value = field(error, key);
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  const tag = field(error, "_tag");
  const name = typeof tag === "string" && tag.trim() !== "" ? tag.trim() : "Failure";
  const refusal = stepRefusal(error);
  return refusal === undefined ? name : `${name}: ${refusal}`;
}
