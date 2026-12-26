// spec/cards/charges.md, "Every charge sends its receipt, and one that has no address for it waits"; spec/cards/charges.md, "A claimed charge is looked up at Stripe before every send, and never sent blindly"
import { createHmac } from "node:crypto";

export type Fate = "succeed" | "decline" | "approve" | "late" | "loseAnswer" | "loseRequest" | "unavailable" | "limited";

interface FakePayment {
  readonly id: string;
  readonly livemode: boolean;
  status: string;
  readonly amount: number;
  readonly currency: string;
  readonly customer: string;
  readonly description?: string | null;
  readonly receipt_email?: string | null;
  readonly metadata: Record<string, string>;
  readonly created: number;
  latest_charge: { id: string; refunded: boolean; disputed: boolean } | null;
  last_payment_error?: { code: string; decline_code: string };
}

type Fee = number | "missing" | "bare" | "euro" | "unreadable" | "refused" | "down";

type RefundFate = "succeeded" | "pending" | "failed" | "failedAtOnce" | "unavailable";

interface FakeRefund {
  readonly id: string;
  readonly payment_intent: string;
  status: string;
}

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

interface Newer {
  /** @throws {unknown} */
  (request: Request): Promise<Response>;
}

export interface FakeHolder {
  readonly email?: string | null;
  readonly customerEmail?: string | null;
  readonly country?: string | null;
}

interface FakePage {
  readonly id: string;
  readonly consent: string;
  readonly customer: string;
  readonly setupIntent: string;
  method: { id: string; fingerprint: string } | undefined;
}

interface Saved {
  readonly at: number;
  readonly form: string;
  readonly status: number;
  readonly body: unknown;
}

export interface StripeCall {
  readonly method: string;
  readonly path: string;
  readonly key: string | null;
  readonly form: Readonly<Record<string, string>>;
}

const allowed: Readonly<Record<string, RegExp>> = {
  "/v1/checkout/sessions": /^(?:mode|allowed_payment_method_types\[0\]|wallet_options\[link\]\[display\]|client_reference_id|metadata\[consent\]|setup_intent_data\[metadata\]\[consent\]|success_url|cancel_url|expires_at|customer|customer_creation|custom_text\[submit\]\[message\])$/u,
  "/v1/payment_intents": /^(?:amount|currency|customer|payment_method|allowed_payment_method_types\[0\]|statement_descriptor_suffix|off_session|confirm|description|receipt_email|metadata\[(?:kind|repository|pull|person)\]|expand\[0\])$/u,
  "/v1/refunds": /^payment_intent$/u,
};
const required: Readonly<Record<string, readonly string[]>> = {
  "/v1/checkout/sessions": ["mode", "allowed_payment_method_types[0]", "success_url", "expires_at"],
  "/v1/payment_intents": ["amount", "currency", "customer", "payment_method", "allowed_payment_method_types[0]", "off_session", "confirm"],
  "/v1/refunds": ["payment_intent"],
};
const declined = { code: "card_declined", decline_code: "generic_decline" };
const approval = { code: "authentication_required", decline_code: "authentication_required" };
const keyLifetime = 24 * 60 * 60 * 1000;

function failure(type: string, code: string | undefined, extra: object = {}) {
  return { error: { type, ...(code === undefined ? {} : { code }), message: "4242 is a private message", ...extra } };
}

function invalid(path: string, form: Readonly<Record<string, string>>): Answer | undefined {
  const known = allowed[path] ?? /^$/u;
  if (Object.keys(form).some((name) => !known.test(name))) return { status: 400, body: failure("invalid_request_error", "parameter_unknown") };
  if ((required[path] ?? []).some((name) => (form[name] ?? "") === "")) return { status: 400, body: failure("invalid_request_error", "parameter_missing") };
  if (path === "/v1/checkout/sessions" && (form.customer === undefined) === (form.customer_creation === undefined)) return { status: 400, body: failure("invalid_request_error", "parameter_invalid") };
  return (form["custom_text[submit][message]"] ?? "").length > 1200 ? { status: 400, body: failure("invalid_request_error", "parameter_invalid") } : undefined;
}

/** @throws {never} */
export function stripeFake(now: () => number, live: boolean, v2?: Newer) {
  let serial = 0;
  const next = (prefix: string) => {
    serial += 1;
    return `${prefix}_${String(serial)}`;
  };
  const payments: FakePayment[] = [];
  const hidden: FakePayment[] = [];
  const pages: FakePage[] = [];
  const attached = new Map<string, string>();
  const holders = new Map<string, FakeHolder>();
  const deleted = new Set<string>();
  const refunds: FakeRefund[] = [];
  const refundFates = new Map<string, RefundFate>();
  const fees = new Map<string, Fee>();
  const disputes: { id: string; payment_intent: string; livemode: boolean; created: number; status: string }[] = [];
  const during: { detach: ((method: string) => Promise<void>) | undefined; detached: (() => Promise<void>) | undefined; listed: (() => Promise<void>) | undefined } = { listed: undefined, detach: undefined, detached: undefined };
  const saved = new Map<string, Saved>();
  const calls: StripeCall[] = [];
  const fates: Fate[] = [];
  const answers = new Map<string, number>();
  let readable = true;
  let detachable = true;
  let customersReadable = true;

  function emailOf(method: string) {
    const holder = holders.get(method);
    return holder?.email === undefined ? `${method}@payers.example` : holder.email;
  }

  function cardOf(method: string) {
    const holder = holders.get(method);
    return { brand: "visa", country: holder?.country === undefined ? "US" : holder.country, last4: "4242" };
  }

  function pay(form: Record<string, string>, quietly = false) {
    const fate = fates[0] === "decline" || fates[0] === "approve" ? fates.shift() : "succeed";
    const refused = fate !== "succeed";
    const method = form.payment_method ?? "";
    if (attached.get(method) !== form.customer) return { status: 400, body: failure("invalid_request_error", undefined) };
    const payment: FakePayment = {
      id: next("pi"),
      livemode: live,
      status: refused ? "requires_payment_method" : "succeeded",
      amount: Number(form.amount),
      currency: form.currency ?? "",
      customer: form.customer ?? "",
      description: form.description ?? null,
      receipt_email: form.receipt_email ?? null,
      metadata: Object.fromEntries(Object.entries(form).flatMap(([name, value]) => {
        const field = /^metadata\[(\w+)\]$/u.exec(name)?.[1];
        return field === undefined ? [] : [[field, value]];
      })),
      created: Math.floor(now() / 1000),
      latest_charge: fate === "approve" ? null : { id: next("ch"), refunded: false, disputed: false },
      ...(refused ? { last_payment_error: fate === "approve" ? approval : declined } : {}),
    };
    (quietly ? hidden : payments).push(payment);
    return refused ? { status: 402, body: failure("card_error", undefined, { ...payment.last_payment_error, payment_intent: payment }) } : { status: 200, body: payment };
  }

  function refunded(form: Record<string, string>): Answer {
    const payment = payments.find((entry) => entry.id === form.payment_intent);
    if (payment === undefined) return { status: 404, body: failure("invalid_request_error", "resource_missing") };
    if (payment.latest_charge === null) return { status: 400, body: failure("invalid_request_error", undefined) };
    const inquired = disputes.some((entry) => entry.payment_intent === payment.id && entry.status.startsWith("warning_"));
    if (payment.latest_charge.disputed && !inquired) return { status: 400, body: failure("invalid_request_error", "charge_disputed") };
    if (payment.latest_charge.refunded) return { status: 400, body: failure("invalid_request_error", "charge_already_refunded") };
    const fate = refundFates.get(payment.id) ?? "succeeded";
    if (fate === "unavailable") return { status: 500, body: failure("api_error", "down") };
    const refund: FakeRefund = { id: next("re"), payment_intent: payment.id, status: fate === "failedAtOnce" ? "failed" : fate };
    refunds.push(refund);
    if (fate === "failed") refund.status = "succeeded";
    if (fate !== "failedAtOnce") payment.latest_charge = { ...payment.latest_charge, refunded: true };
    return { status: 200, body: { ...refund } };
  }

  function posted(path: string, form: Record<string, string>): Answer {
    if (path === "/v1/checkout/sessions") {
      if (deleted.has(form.customer ?? "")) return { status: 400, body: failure("invalid_request_error", "resource_missing") };
      const page: FakePage = { id: next("cs"), consent: form["metadata[consent]"] ?? "", customer: form.customer ?? next("cus"), setupIntent: next("seti"), method: undefined };
      pages.push(page);
      return { status: 200, body: { id: page.id, livemode: live, url: `https://checkout.stripe.com/c/${page.id}` } };
    }
    if (path === "/v1/payment_intents") return pay(form);
    if (path === "/v1/refunds") return refunded(form);
    const method = /^\/v1\/payment_methods\/(\w+)\/detach$/u.exec(path)?.[1];
    if (method !== undefined && detachable) {
      if (!attached.delete(method)) return { status: 400, body: failure("invalid_request_error", undefined) };
      return { status: 200, body: { id: method } };
    }
    return { status: 503, body: failure("api_error", "down") };
  }

  function pageOf<T extends { readonly id: string }>(url: URL, entries: readonly T[]): Answer {
    const after = url.searchParams.get("starting_after");
    const from = after === null ? 0 : entries.findIndex((entry) => entry.id === after) + 1;
    return { status: 200, body: { data: entries.slice(from, from + 2), has_more: entries.length > from + 2 } };
  }

  function withFee(payment: FakePayment): Answer {
    const fee = fees.get(payment.id) ?? 45;
    if (fee === "refused") return { status: 403, body: failure("invalid_request_error", undefined) };
    if (fee === "down") return { status: 500, body: failure("api_error", "down") };
    const id = `txn_${payment.id}`;
    const told = fee === "missing" ? null : fee === "bare" ? id : { id, fee: fee === "unreadable" ? "45" : fee === "euro" ? 45 : fee, currency: fee === "euro" ? "eur" : "usd" };
    return { status: 200, body: { ...payment, latest_charge: payment.latest_charge === null ? null : { ...payment.latest_charge, balance_transaction: told } } };
  }

  function got(url: URL): Answer {
    const told = answers.get(url.pathname) ?? 0;
    if (told !== 0) return { status: told, body: told === 200 ? { surprise: true } : failure("api_error", undefined) };
    const intent = /^\/v1\/setup_intents\/(\w+)$/u.exec(url.pathname)?.[1];
    if (intent !== undefined) {
      const page = pages.find((entry) => entry.setupIntent === intent);
      const method = page?.method;
      if (page === undefined || method === undefined) return { status: 404, body: failure("invalid_request_error", "resource_missing") };
      return { status: 200, body: { id: intent, livemode: live, status: "succeeded", metadata: { consent: page.consent }, customer: page.customer, payment_method: { id: method.id, livemode: live, customer: attached.get(method.id) ?? null, billing_details: { email: emailOf(method.id) }, card: { ...cardOf(method.id), fingerprint: method.fingerprint } } } };
    }
    if (url.pathname === "/v1/payment_intents") {
      const since = Number(url.searchParams.get("created[gte]"));
      return pageOf(url, payments.filter((entry) => entry.created >= since).toReversed());
    }
    if (url.pathname === "/v1/disputes") {
      const since = Number(url.searchParams.get("created[gte]"));
      const about = url.searchParams.get("payment_intent");
      return pageOf(url, disputes.filter((entry) => entry.created >= since && (about === null || entry.payment_intent === about)).toReversed());
    }
    if (url.pathname === "/v1/refunds") return pageOf(url, refunds.filter((entry) => entry.payment_intent === url.searchParams.get("payment_intent")).toReversed());
    const one = /^\/v1\/payment_intents\/(\w+)$/u.exec(url.pathname)?.[1];
    const payment = payments.find((entry) => entry.id === one);
    if (payment !== undefined) return url.searchParams.getAll("expand[]").includes("latest_charge.balance_transaction") ? withFee(payment) : { status: 200, body: payment };
    const customer = /^\/v1\/customers\/(\w+)\/payment_methods$/u.exec(url.pathname)?.[1];
    if (customer !== undefined && deleted.has(customer)) return { status: 404, body: failure("invalid_request_error", "resource_missing") };
    if (customer !== undefined) return { status: 200, body: { data: [...attached].filter(([, owner]) => owner === customer).map(([id]) => ({ id, billing_details: { address: null, email: emailOf(id), name: "Private Name", phone: null }, card: cardOf(id) })), has_more: false } };
    const about = /^\/v1\/customers\/(\w+)$/u.exec(url.pathname)?.[1];
    if (about !== undefined && !customersReadable) return { status: 403, body: failure("invalid_request_error", undefined) };
    if (about !== undefined && deleted.has(about)) return { status: 200, body: { id: about, deleted: true } };
    if (about !== undefined) return { status: 200, body: { id: about, livemode: live, email: [...attached].filter(([, owner]) => owner === about).map(([id]) => holders.get(id)?.customerEmail ?? null).find((email) => email !== null) ?? null } };
    return { status: 404, body: failure("invalid_request_error", "resource_missing") };
  }

  return {
    payments,
    pages,
    calls,
    attached,
    holders,
    fates,
    answers,
    refunds,
    refundFates,
    fees,
    during,
    /** @throws {never} */
    deleteCustomer(customer: string): void {
      deleted.add(customer);
      for (const [method, owner] of attached) if (owner === customer) attached.delete(method);
    },
    /** @throws {never} */
    reveal(): FakePayment[] {
      const shown = hidden.splice(0);
      payments.push(...shown);
      return shown;
    },
    /** @throws {never} */
    dispute(payment: string, status = "needs_response"): void {
      const found = payments.find((entry) => entry.id === payment);
      if (found !== undefined && found.latest_charge !== null) found.latest_charge = { ...found.latest_charge, disputed: true };
      disputes.push({ id: next("du"), payment_intent: payment, livemode: live, created: Math.floor(now() / 1000), status });
    },
    /** @throws {never} */
    failRefund(payment: string) {
      for (const refund of refunds) if (refund.payment_intent === payment) refund.status = "failed";
      const back = payments.find((entry) => entry.id === payment);
      if (back !== undefined && back.latest_charge !== null) back.latest_charge = { ...back.latest_charge, refunded: false };
      return { id: refunds.find((refund) => refund.payment_intent === payment)?.id ?? "", payment_intent: payment, status: "failed" };
    },
    /** @throws {never} */
    setReadable(value: boolean): void {
      readable = value;
    },
    /** @throws {never} */
    setCustomersReadable(value: boolean): void {
      customersReadable = value;
    },
    /** @throws {never} */
    setDetachable(value: boolean): void {
      detachable = value;
    },
    /** @throws {never} */
    finish(page: FakePage, fingerprint: string, holder: FakeHolder = {}) {
      page.method = { id: next("pm"), fingerprint };
      attached.set(page.method.id, page.customer);
      holders.set(page.method.id, holder);
      return { mode: "setup", metadata: { consent: page.consent }, setup_intent: page.setupIntent };
    },
    /** @throws {never} */
    fetch: (async (input: Parameters<typeof globalThis.fetch>[0], init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.origin !== "https://api.stripe.com") throw new TypeError(`unexpected host ${url.origin}`);
      if (v2 !== undefined && url.pathname.startsWith("/v2/")) return await v2(request);
      const text = await request.text();
      const form = Object.fromEntries(new URLSearchParams(text));
      const key = request.headers.get("idempotency-key");
      calls.push({ method: request.method, path: url.pathname, key, form });
      if (request.headers.get("authorization") !== `Bearer ${live ? "rk_live_abc" : "rk_test_abc"}`) return Response.json(failure("invalid_request_error", "bad_key"), { status: 401 });
      if (request.method === "GET") {
        if (!readable) throw new TypeError("connection lost");
        const answer = got(url);
        if (url.pathname === "/v1/payment_intents") await during.listed?.();
        return Response.json(answer.body, { status: answer.status });
      }
      const fate = url.pathname === "/v1/payment_intents" && fates[0] !== "decline" && fates[0] !== "approve" ? fates.shift() : undefined;
      const wrong = invalid(url.pathname, form);
      if (wrong !== undefined) return Response.json(wrong.body, { status: wrong.status });
      if (fate === "loseRequest") throw new TypeError("connection lost");
      if (fate === "limited") return Response.json(failure("invalid_request_error", "rate_limit"), { status: 429 });
      const before = key === null ? undefined : saved.get(key);
      if (before !== undefined && now() - before.at < keyLifetime) {
        if (before.form !== text) return Response.json(failure("idempotency_error", undefined), { status: 400 });
        return Response.json(before.body, { status: before.status });
      }
      const detaching = /^\/v1\/payment_methods\/(\w+)\/detach$/u.exec(url.pathname)?.[1];
      if (detaching !== undefined) await during.detach?.(detaching);
      if (fate === "late") pay(form, true);
      const answer = fate === "unavailable" || fate === "late" ? { status: 500, body: failure("api_error", "down") } : posted(url.pathname, form);
      if (detaching !== undefined) await during.detached?.();
      if (key !== null && answer.status !== 503) saved.set(key, { at: now(), form: text, status: answer.status, body: structuredClone(answer.body) });
      if (fate === "loseAnswer") throw new TypeError("connection lost");
      return Response.json(answer.body, { status: answer.status });
    }) as typeof globalThis.fetch,
  };
}

/** @throws {never} */
export function signature(secret: string, at: number, body: string): string {
  return `t=${String(at)},v0=deadbeef,v1=${"0".repeat(64)},v1=${createHmac("sha256", secret).update(`${String(at)}.${body}`).digest("hex")},payload=abc`;
}
