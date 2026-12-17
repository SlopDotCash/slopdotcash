import * as Model from "../gen/assistant.ts";

export type RedactedEffect =
  | { readonly tag: "Said"; readonly text: string }
  | { readonly tag: "Filled"; readonly page: Model.Page; readonly cardRedacted: true }
  | { readonly tag: "Submitted"; readonly page: Model.Page; readonly amount: number };

export interface PublicAssistantState {
  readonly seen: Model.Seen;
  readonly phase: Model.Phase;
  readonly budget: number;
  readonly page: Model.Page;
  readonly waiting: boolean;
  readonly bill: Model.Bill;
  readonly charged: number;
  readonly request: number;
  readonly answered: number;
  readonly pendingCount: number;
  readonly delivered: number;
  readonly cardSaved: boolean;
  readonly done: readonly RedactedEffect[];
}

export interface ValidatedHearInput {
  readonly event?: Model.Event;
  readonly saveCard?: string;
  readonly said?: "begin" | "confirm" | "decline" | "restart";
}

export const MAX_BODY_BYTES = 16_384;
export const MAX_CARD_LENGTH = 128;
export const SAFE_SESSION = /^[a-zA-Z0-9._-]{1,64}$/;

export class CorruptStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CorruptStateError";
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const isJsonContentType = (header: string | null): boolean => {
  const normalized = (header ?? "").trim().toLowerCase();
  return normalized === "application/json" || normalized.startsWith("application/json;");
};

export const isPage = (value: unknown): value is Model.Page =>
  value === "Unknown" || value === "Genuine" || value === "Lookalike";

export const isSaid = (value: unknown): value is "begin" | "confirm" | "decline" | "restart" =>
  value === "begin" || value === "confirm" || value === "decline" || value === "restart";

export const redactEffect = (effect: Model.Effect): RedactedEffect => {
  switch (effect.tag) {
    case "Said":
      return { tag: "Said", text: effect.text };
    case "Filled":
      return { tag: "Filled", page: effect.page, cardRedacted: true };
    case "Submitted":
      return { tag: "Submitted", page: effect.page, amount: effect.amount };
  }
};

export const parseRedactedEffect = (raw: unknown): RedactedEffect | undefined => {
  if (!isRecord(raw)) return undefined;
  if (raw.tag === "Said" && typeof raw.text === "string") {
    return { tag: "Said", text: raw.text };
  }
  if (raw.tag === "Filled" && isPage(raw.page)) {
    return { tag: "Filled", page: raw.page, cardRedacted: true };
  }
  if (
    raw.tag === "Submitted" &&
    isPage(raw.page) &&
    typeof raw.amount === "number" &&
    Number.isSafeInteger(raw.amount) &&
    raw.amount >= 0
  ) {
    return { tag: "Submitted", page: raw.page, amount: raw.amount };
  }
  return undefined;
};

export const toPublicState = (
  state: Model.Assistant,
  done: readonly RedactedEffect[],
): PublicAssistantState => ({
  seen: Model.seen(state),
  phase: state.phase,
  budget: state.budget,
  page: state.page,
  waiting: state.waiting,
  bill: state.bill,
  charged: state.charged,
  request: state.request,
  answered: state.answered,
  pendingCount: state.pending.length,
  delivered: state.delivered,
  cardSaved: Model.declassifyCardSaved(state.card),
  done,
});

const encoder = new TextEncoder();

const sha256 = async (text: string): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text)));

const equalDigest = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i += 1) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
};

interface ParsedTokenTable {
  readonly raw: string;
  readonly entries: readonly { readonly digest: Uint8Array; readonly actor: Model.Actor }[];
}

let cachedTokens: ParsedTokenTable | undefined;

export const authenticateAssistantSender = async (
  rawTokens: string | undefined,
  authHeader: string | null,
): Promise<
  | { readonly ok: true; readonly by: Model.Actor }
  | { readonly ok: false; readonly status: 401 | 500; readonly error: string }
> => {
  if (typeof rawTokens !== "string") {
    return { ok: false, status: 500, error: "SENDER_TOKENS is not configured" };
  }
  let table = cachedTokens?.raw === rawTokens ? cachedTokens : undefined;
  if (!table) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawTokens);
    } catch {
      return { ok: false, status: 500, error: "SENDER_TOKENS is not valid JSON" };
    }
    if (!isRecord(parsed)) {
      return { ok: false, status: 500, error: "SENDER_TOKENS must be a JSON object" };
    }
    const entries: { readonly digest: Uint8Array; readonly actor: Model.Actor }[] = [];
    for (const [token, name] of Object.entries(parsed)) {
      const actor = Model.parseSender(name);
      if (actor === undefined || token.length === 0) {
        return { ok: false, status: 500, error: "SENDER_TOKENS contains an invalid entry" };
      }
      entries.push({ digest: await sha256(token), actor });
    }
    table = { raw: rawTokens, entries };
    cachedTokens = table;
  }
  const token = /^Bearer (\S+)$/i.exec(authHeader ?? "")?.[1];
  if (token === undefined) {
    return { ok: false, status: 401, error: "sign in with a sender token" };
  }
  const candidate = await sha256(token);
  let matched: Model.Actor | undefined;
  for (const entry of table.entries) {
    if (equalDigest(entry.digest, candidate)) {
      matched = entry.actor;
    }
  }
  if (matched === undefined) {
    return { ok: false, status: 401, error: "sign in with a sender token" };
  }
  return { ok: true, by: matched };
};

export const validateHearPayload = (
  payload: unknown,
):
  | { readonly ok: true; readonly input: ValidatedHearInput }
  | { readonly ok: false; readonly status: 400 | 403; readonly error: string } => {
  if (!isRecord(payload)) {
    return { ok: false, status: 400, error: "body must be a JSON object" };
  }
  if (Object.hasOwn(payload, "by")) {
    return { ok: false, status: 400, error: "the sender comes from sign-in, never from the body" };
  }
  if (
    Object.hasOwn(payload, "page") ||
    Object.hasOwn(payload, "bills") ||
    Object.hasOwn(payload, "choices")
  ) {
    return {
      ok: false,
      status: 403,
      error: "cannot forge World or Agent inputs; send signed events as each actor",
    };
  }
  if (payload.event !== undefined) {
    if (payload.saveCard !== undefined || payload.said !== undefined) {
      return { ok: false, status: 400, error: "send either event or saveCard/said, not both" };
    }
    const event = Model.parseEvent(payload.event);
    if (event === undefined) {
      return { ok: false, status: 400, error: "not a well-formed event" };
    }
    return { ok: true, input: { event } };
  }
  let saveCard: string | undefined;
  if (payload.saveCard !== undefined) {
    if (typeof payload.saveCard !== "string" || payload.saveCard.length === 0 || payload.saveCard.length > MAX_CARD_LENGTH) {
      return { ok: false, status: 400, error: "saveCard must be a non-empty string" };
    }
    saveCard = payload.saveCard;
  }
  let said: "begin" | "confirm" | "decline" | "restart" | undefined;
  if (payload.said !== undefined) {
    if (!isSaid(payload.said)) {
      return { ok: false, status: 400, error: "said must be begin, confirm, decline, or restart" };
    }
    said = payload.said;
  }
  if (saveCard === undefined && said === undefined) {
    return { ok: false, status: 400, error: "body must contain event, saveCard, or said" };
  }
  return { ok: true, input: { saveCard, said } };
};

export const loadAssistantColdStateStrict = (
  rawState: unknown,
  doneRows: readonly { readonly entry: string }[],
  receiptRows: readonly { readonly delivery: number }[],
  legacyDone: unknown,
  legacyReceipts: unknown,
): {
  readonly state: Model.Assistant;
  readonly restarted: boolean;
  readonly done: RedactedEffect[];
  readonly receipts: Set<number>;
  readonly migratedDone: RedactedEffect[];
  readonly migratedReceipts: number[];
} => {
  const done: RedactedEffect[] = [];
  for (const row of doneRows) {
    let rawEntry: unknown;
    try {
      rawEntry = JSON.parse(row.entry);
    } catch {
      throw new CorruptStateError("persisted assistant_done row contains invalid JSON");
    }
    const parsed = parseRedactedEffect(rawEntry);
    if (!parsed) {
      throw new CorruptStateError("persisted assistant_done row failed validation");
    }
    done.push(parsed);
  }
  const receipts = new Set<number>();
  for (const row of receiptRows) {
    if (typeof row.delivery !== "number" || !Number.isSafeInteger(row.delivery) || row.delivery < 1) {
      throw new CorruptStateError("persisted assistant_receipts row failed validation");
    }
    receipts.add(row.delivery);
  }
  const migratedDone: RedactedEffect[] = [];
  if (legacyDone !== undefined) {
    if (!Array.isArray(legacyDone)) {
      throw new CorruptStateError("persisted legacy assistant done log is not an array");
    }
    for (const item of legacyDone) {
      const parsed = parseRedactedEffect(item);
      if (!parsed) {
        throw new CorruptStateError("persisted legacy assistant done entry failed validation");
      }
      if (done.length === 0) migratedDone.push(parsed);
    }
  }
  const migratedReceipts: number[] = [];
  if (legacyReceipts !== undefined) {
    if (!Array.isArray(legacyReceipts)) {
      throw new CorruptStateError("persisted legacy assistant receipts is not an array");
    }
    for (const item of legacyReceipts) {
      if (typeof item !== "number" || !Number.isSafeInteger(item) || item < 1) {
        throw new CorruptStateError("persisted legacy assistant receipt failed validation");
      }
      if (!receipts.has(item)) migratedReceipts.push(item);
    }
  }
  if (rawState === undefined) {
    if (done.length > 0 || receipts.size > 0 || migratedDone.length > 0 || migratedReceipts.length > 0) {
      throw new CorruptStateError("persisted assistant logs exist without assistant state");
    }
    return {
      state: Model.initial,
      restarted: false,
      done,
      receipts,
      migratedDone,
      migratedReceipts,
    };
  }
  const parsedState = Model.parseState(rawState);
  if (parsedState === undefined) {
    throw new CorruptStateError("persisted assistant state failed validation");
  }
  const restartedState = Model.step(parsedState, { type: "restart" }, "World").state;
  const restarted =
    restartedState.phase !== parsedState.phase ||
    restartedState.budget !== parsedState.budget ||
    restartedState.page !== parsedState.page ||
    restartedState.waiting !== parsedState.waiting;
  return {
    state: restartedState,
    restarted,
    done,
    receipts,
    migratedDone,
    migratedReceipts,
  };
};
