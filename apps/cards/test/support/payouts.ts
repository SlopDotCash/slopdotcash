// spec/cards/payouts.md, "Story: Pay a project its share once a month, and never twice"

export type PayoutFate = "succeed" | "loseAnswer" | "loseRequest" | "refuse" | "down" | "limited";

interface FakeMethod {
  readonly id: string;
  readonly created: string;
  archived: boolean;
  readonly country: string;
  usable: string;
}

interface FakeAccount {
  readonly id: string;
  email: string;
  country: string;
  readonly entity: string;
  name: string | null;
  address: string | null;
  capability: string;
  closed: boolean;
  readonly methods: FakeMethod[];
}

export interface FakeIntent {
  readonly id: string;
  readonly object: "v2.money_management.payout_intent";
  readonly livemode: boolean;
  status: string;
  readonly created: string;
  readonly amount: { value: number; currency: string };
  readonly from: { financial_account: string; currency: string };
  readonly to: { recipient: string; payout_method: string; currency: string };
  metadata: Record<string, string> | null;
  status_transitions: { posted_at: string | null };
  next_action: { type: string; handle_failure?: { failure_reason: string } } | null;
}

export interface PayoutCall {
  readonly method: string;
  readonly path: string;
  readonly key: string | null;
  readonly body: unknown;
  readonly context: string | null;
}

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

const month = 30 * 24 * 60 * 60 * 1000;
const intents = "/v2/money_management/payout_intents";
const known: Readonly<Record<string, readonly string[]>> = {
  "/v2/core/accounts": ["contact_email", "display_name", "identity.country", "identity.entity_type", "configuration.recipient.capabilities.bank_accounts.ach.requested", "configuration.recipient.capabilities.bank_accounts.fps.requested", "configuration.recipient.capabilities.bank_accounts.sepa.requested", "configuration.recipient.capabilities.bank_accounts.local.requested"],
  "/v2/core/account_links": ["account", "use_case.type", ...["account_onboarding", "account_update"].flatMap((type) => ["return_url", "refresh_url", "collection_options.fields", "collection_options.future_requirements"].map((name) => `use_case.${type}.${name}`))],
  [intents]: ["from.financial_account", "from.currency", "to.recipient", "to.payout_method", "amount.value", "amount.currency", "description", "metadata.kind", "metadata.payout", "metadata.repository", "metadata.month"],
};

function leaves(value: unknown, path = ""): readonly string[] {
  if (typeof value !== "object" || value === null) return [path];
  return Object.entries(value).flatMap(([name, held]) => leaves(held, path === "" ? name : `${path}.${name}`));
}

function failure(status: number, code: string): Answer {
  return { status, body: { error: { code, message: "Jane Private 000123456789 is a private message" } } };
}

/** @throws {never} */
export function millisOf(run: () => void): number {
  const started = performance.now();
  run();
  return performance.now() - started;
}

/** @throws {never} */
export function payoutsFake(now: () => number, live: boolean) {
  let serial = 0;
  const next = (prefix: string) => {
    serial += 1;
    return `${prefix}_${String(serial)}`;
  };
  const at = () => new Date(now()).toISOString();
  const accounts: FakeAccount[] = [];
  const made: FakeIntent[] = [];
  const links: { readonly account: string; readonly type: string; readonly returnUrl: string }[] = [];
  const calls: PayoutCall[] = [];
  const fates: PayoutFate[] = [];
  const saved = new Map<string, { readonly at: number; readonly text: string; readonly body: unknown }>();
  const state = { listable: true, readable: true, cancels: true, numbered: true, funds: 100_000_000 as number | undefined };
  const during: { sending: (() => Promise<void>) | undefined } = { sending: undefined };

  function pageOf<T extends { readonly id: string }>(url: URL, entries: readonly T[]): Answer {
    const from = Number(url.searchParams.get("page") ?? "0");
    const more = entries.length > from + 2;
    return { status: 200, body: { data: entries.slice(from, from + 2), next_page_url: more ? `${url.pathname}?page=${String(from + 2)}` : null, previous_page_url: null } };
  }

  function methodOf(method: FakeMethod) {
    return { id: method.id, object: "v2.money_management.payout_method", type: "bank_account", created: method.created, livemode: live, archived: method.archived, restricted: false, usage_status: { payments: method.usable, transfers: "ineligible" }, bank_account: { country: method.country, last4: "6789" } };
  }

  function got(url: URL, context: string | null): Answer {
    if (!state.readable) return failure(500, "api_error");
    const holding = /^\/v2\/money_management\/financial_accounts\/([^/]+)$/u.exec(url.pathname)?.[1];
    if (holding !== undefined) {
      const available: Record<string, unknown> = state.funds === undefined ? {} : { usd: { value: state.funds, currency: "usd" } };
      return { status: 200, body: { id: holding, object: "v2.money_management.financial_account", livemode: live, status: "open", balance: { available, inbound_pending: {}, outbound_pending: {} } } };
    }
    if (url.pathname === intents) return state.listable ? pageOf(url, state.numbered ? made : made.map((entry) => ({ ...entry, metadata: null }))) : failure(500, "api_error");
    if (url.pathname === "/v2/money_management/payout_methods") {
      const account = accounts.find((entry) => entry.id === context);
      return account === undefined ? failure(400, "invalid_context") : pageOf(url, account.methods.map(methodOf));
    }
    const intent = made.find((entry) => `${intents}/${entry.id}` === url.pathname);
    if (intent !== undefined) return { status: 200, body: intent };
    const account = accounts.find((entry) => `/v2/core/accounts/${entry.id}` === url.pathname);
    if (account === undefined) return failure(404, "not_found");
    const include = new Set([...url.searchParams].filter(([name]) => name.startsWith("include[")).map(([, value]) => value));
    const person = account.entity === "individual";
    const [first, ...rest] = (account.name ?? "").split(" ");
    const address = account.address === null ? null : { country: account.address, line1: "1 Private Road" };
    return { status: 200, body: {
      id: account.id, object: "v2.core.account", livemode: live, closed: account.closed, contact_email: account.email,
      identity: include.has("identity") ? { country: account.country.toLowerCase(), entity_type: account.entity, individual: person && account.name !== null ? { given_name: first, surname: rest.join(" "), address } : null, business_details: person ? null : { registered_name: account.name, address } } : null,
      configuration: include.has("configuration.recipient") ? { recipient: { capabilities: { bank_accounts: { ach: { status: account.capability, status_details: [] } } } } } : null,
    } };
  }

  function sent(body: { from: FakeIntent["from"]; to: { recipient: string; payout_method: string }; amount: FakeIntent["amount"]; metadata: Record<string, string> }): Answer {
    const account = accounts.find((entry) => entry.id === body.to.recipient);
    if (account?.capability !== "active") return failure(400, "recipient_capability_not_active");
    if (!account.methods.some((method) => method.id === body.to.payout_method && !method.archived)) return failure(400, "payout_method_disabled");
    const intent: FakeIntent = { id: next("poi"), object: "v2.money_management.payout_intent", livemode: live, status: "processing", created: at(), amount: body.amount, from: body.from, to: { ...body.to, currency: "usd" }, metadata: body.metadata, status_transitions: { posted_at: null }, next_action: null };
    made.push(intent);
    return { status: 200, body: intent };
  }

  function posted(path: string, body: never): Answer {
    if (path === intents) return sent(body);
    if (path === "/v2/core/accounts") {
      const { contact_email: email, identity } = body as { contact_email: string; identity: { country: string; entity_type: string } };
      const account: FakeAccount = { id: next("acct"), email, country: identity.country.toUpperCase(), entity: identity.entity_type, name: null, address: null, capability: "restricted", closed: false, methods: [] };
      accounts.push(account);
      return { status: 200, body: { id: account.id, livemode: live, identity: null, configuration: null } };
    }
    const updated = accounts.find((entry) => `/v2/core/accounts/${entry.id}` === path);
    if (updated !== undefined) {
      updated.email = (body as { contact_email: string }).contact_email;
      return { status: 200, body: { id: updated.id, livemode: live, identity: null, configuration: null } };
    }
    if (path === "/v2/core/account_links") {
      const { account, use_case: use } = body as { account: string; use_case: { type: string } & Record<string, { return_url: string }> };
      links.push({ account, type: use.type, returnUrl: use[use.type]?.return_url ?? "" });
      return { status: 200, body: { url: `https://accounts.stripe.com/r/${account}#${String(links.length)}`, expires_at: at() } };
    }
    const cancelled = made.find((entry) => `${intents}/${entry.id}/cancel` === path);
    if (cancelled === undefined) return failure(404, "not_found");
    if (!state.cancels || cancelled.status === "posted") return failure(400, "not_cancelable");
    cancelled.status = "canceled";
    cancelled.next_action = null;
    return { status: 200, body: cancelled };
  }

  return {
    accounts, made, links, calls, fates, state, during,
    /** @throws {never} */
    finish(id: string, details: { readonly name: string; readonly address?: string; readonly bank?: string }): void {
      const account = accounts.find((entry) => entry.id === id);
      if (account === undefined) return;
      account.name = details.name;
      account.address = details.address ?? account.country;
      account.capability = "active";
      account.methods.push({ id: next("pm"), created: at(), archived: false, country: details.bank ?? account.country, usable: "eligible" });
    },
    /** @throws {never} */
    move(intent: FakeIntent, status: "posted" | "failed" | "confirm", reason = "payout_method_closed", postedAt: string | null = at()): void {
      intent.status_transitions.posted_at = status === "posted" ? postedAt : intent.status_transitions.posted_at;
      intent.status = status === "posted" ? "posted" : "requires_action";
      intent.next_action = status === "posted" ? null : status === "failed" ? { type: "handle_failure", handle_failure: { failure_reason: reason } } : { type: "confirm" };
    },
    /** @throws {unknown} */
    async answer(request: Request): Promise<Response> {
      const url = new URL(request.url);
      const text = await request.text();
      const body = text === "" ? undefined : JSON.parse(text) as unknown;
      const key = request.headers.get("idempotency-key");
      const context = request.headers.get("stripe-context");
      calls.push({ method: request.method, path: url.pathname, key, body, context });
      const send = (answer: Answer) => Response.json(answer.body, { status: answer.status });
      if (request.headers.get("authorization") !== `Bearer ${live ? "rk_live_pay" : "rk_test_pay"}`) return send(failure(401, "bad_key"));
      if (request.headers.get("stripe-version") !== "2026-12-16.endive") return send(failure(400, "bad_version"));
      if (request.method === "GET") return send(got(url, context));
      if (key === null || request.headers.get("content-type")?.startsWith("application/json") !== true) return send(failure(400, "bad_request"));
      const fields = known[url.pathname] ?? (url.pathname.startsWith("/v2/core/accounts/") ? ["contact_email"] : []);
      if (!url.pathname.endsWith("/cancel") && leaves(body).some((name) => !fields.includes(name))) return send(failure(400, "parameter_unknown"));
      const fate = url.pathname === intents ? fates.shift() ?? "succeed" : "succeed";
      if (url.pathname === intents) await during.sending?.();
      if (fate === "loseRequest") throw new TypeError("connection lost");
      if (fate === "refuse") return send(failure(400, "payout_method_disabled"));
      if (fate === "down") return send(failure(500, "api_error"));
      if (fate === "limited") return send(failure(429, "rate_limit"));
      const before = saved.get(key);
      if (before !== undefined && now() - before.at < month) return send(before.text === text ? { status: 200, body: before.body } : failure(409, "idempotency_error"));
      const answer = posted(url.pathname, body as never);
      if (answer.status === 200) saved.set(key, { at: now(), text, body: structuredClone(answer.body) });
      if (fate === "loseAnswer") throw new TypeError("connection lost");
      return send(answer);
    },
  };
}
