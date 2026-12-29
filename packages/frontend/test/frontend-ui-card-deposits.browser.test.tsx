// spec/frontend/feePages.md, "The card gate's deposit is exactly US$5 in a chain's stablecoin, or the SLOP its ask fixed, kept to the address its ask fixed"
import "./support/pages.css";
import { cardDepositItem } from "@repo/backend/client";
import { webCrypto } from "@repo/platform/crypto";
import { Effect, Exit, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { type Hex, decodeFunctionData } from "viem";
import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cardLedgers } from "../gen/fees__cardDeposits.ts";
import { CardDepositPage } from "../src/screens/fee/CardDepositPage.tsx";
import { cardDepositSetup, type FeeSetupLayer } from "../src/screens/fee/cardDeposit.vibe";
import { type FeePay, type PayAddress, openPayPage } from "../src/screens/fee/payFlow.vibe";
import { RecordTermsPage } from "../src/screens/public/RecordTermsPage.tsx";
import { cardFeeTerms } from "../src/wallets/fee/cardTerms.ts";
import { WalletChoice, walletChoiceServices } from "../src/wallets/core/discovery.vibe";
import { sessionSlots } from "../src/wallets/core/slots.ts";
import { depositedKey, feeDepositKey, publishedTerms, publishedWay } from "../src/wallets/fee/feeCalls.ts";
import { announce, depositAbi, fakeChain } from "./support/feeChain.ts";

const repositoryId = 7501;
const number = 7;
const item = cardDepositItem(repositoryId, number) ?? "";
const project = `0x${"7".repeat(40)}`;
const published = cardLedgers.map((ledger, index) => ({ ...ledger, contract: `0x${String(index + 1).repeat(40)}`, startBlock: 1, feeWallet: publishedTerms.feeWallet.toLowerCase(), closed: false }));
const [base, robinhood] = published;
if (base === undefined || robinhood === undefined) throw new Error("two split ledgers");
const terms = cardFeeTerms(published);
const amount = "5000000";
const askedAt = "2026-12-26T10:00:00.000Z";
const address: PayAddress = { kind: "cardDeposit", owner: "acme", repo: "widget", number: String(number), repositoryId: String(repositoryId) };
const hash = `0x${"a".repeat(64)}`;
const cleanups: Array<() => unknown> = [];

function way(ledger: typeof base, overrides: Record<string, unknown> = {}) {
  const network = terms.networks.find((each) => each.network === ledger?.chain);
  const token = network?.tokens[0];
  return { ledger: ledger?.ledger, network: ledger?.chain, chainId: network?.chainId, contract: ledger?.contract, token: token?.address, symbol: token?.symbol, decimals: 6, amount, keptTo: publishedTerms.feeWallet.toLowerCase(), ...overrides };
}

const both = (overrides: Record<string, unknown> = {}) => [way(base, overrides), way(robinhood, overrides)];

function record(due: ReadonlyArray<unknown>, more: Record<string, unknown> = {}) {
  return { schema: "slop-card-deposit-v1", repositoryId, pullNumber: number, item, amount, shared: false, paysProject: false, onHold: false, askedAt, due, blocked: false, paid: null, outcome: null, outcomeAt: null, resolveTransaction: null, ...more };
}

const paid = (ledger = "base-split", more: Record<string, unknown> = {}) => ({ at: askedAt, network: ledger, depositId: 4, token: way(base).token, amount, transaction: hash, finalized: true, ...more });

interface Served {
  record: unknown;
  github: "found" | "missing" | "down";
  readonly headers: string[];
}

function served(state: Partial<Served> = {}) {
  const held: Served = { record: undefined, github: "found", headers: [], ...state };
  const fetch: typeof globalThis.fetch = (input, init) => {
    const request = new Request(input instanceof Request ? input.url : String(input), init);
    const url = new URL(request.url);
    if (url.host === "api.github.com") {
      held.headers.push(...[...request.headers.keys()].filter((name) => name !== "accept"));
      if (held.github === "down") return Promise.resolve(new Response(null, { status: 403 }));
      return Promise.resolve(held.github === "missing" || url.pathname !== "/repos/acme/widget" ? new Response(null, { status: 404 }) : Response.json({ id: repositoryId, full_name: "Acme/Widget" }));
    }
    if (url.pathname === `/api/v1/submission-fee/cards/${String(repositoryId)}/${String(number)}` && held.record !== undefined) return Promise.resolve(Response.json(held.record));
    return Promise.resolve(new Response(null, { status: 404 }));
  };
  return { held, fetch };
}

const setupOf = (fetch: typeof globalThis.fetch, ledgers = published): FeeSetupLayer => Layer.merge(cardDepositSetup(ledgers), Layer.succeed(FetchHttpClient.Fetch, fetch));

function started(fetch: typeof globalThis.fetch, ledgers = published) {
  const runtime = ManagedRuntime.make(Layer.mergeAll(walletChoiceServices, webCrypto, FetchHttpClient.layer, setupOf(fetch, ledgers)));
  cleanups.push(() => runtime.dispose());
  return runtime;
}

async function render(view: ReactNode) {
  const root: Root = createRoot(document.body.appendChild(document.createElement("div")));
  cleanups.push(() => root.unmount());
  await Promise.resolve(root.render(view));
}

const open = (state: Partial<Served>, ledgers = published) => {
  const { fetch, held } = served(state);
  return render(<CardDepositPage address={{ owner: "acme", repo: "widget", number: String(number) }} setup={setupOf(fetch, ledgers)} />).then(() => held);
};

const words = () => (document.querySelector("main")?.textContent ?? "").replace(/\s+/gu, " ");
const says = (text: string) => expect.poll(words, { timeout: 10_000 }).toContain(text);
const button = (name: string) => page.getByRole("button", { name, exact: true });
const offers = () => button("Pay from a wallet").elements().length;

const pictures = import.meta.env.VITE_CARD_PICTURES as string | undefined;

async function fits(name: string) {
  for (const [width, label] of [[1280, name], [320, `${name}-320`]] as const) {
    await page.viewport(width, 900);
    expect(document.documentElement.scrollWidth, `${name} at ${String(width)}`).toBeLessThanOrEqual(width);
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    if (pictures) await page.screenshot({ path: `${pictures}/${label}.png`, element: document.documentElement });
  }
  await page.viewport(1280, 900);
}

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
  document.body.replaceChildren();
  sessionStorage.clear();
});

const state = (pay: FeePay) => Effect.gen(function* () {
  const held = yield* pay.machine.get();
  const shown = yield* pay.shown();
  return { page: held.page, ways: held.dueWays, due: shown.record?.due.map((each) => each.symbol) ?? [], refused: shown.message.includes("could not be checked") };
});

describe("Pay the card gate's deposit", () => {
  // spec/frontend/feePages.md, "The card gate's deposit is exactly US$5 in a chain's stablecoin, or the SLOP its ask fixed, kept to the address its ask fixed"
  it("offers only published ways", async () => {
    const look = (held: unknown, ledgers = published) => started(served({ record: held }).fetch, ledgers).runPromise(Effect.flatMap(openPayPage(address, sessionSlots()), state));
    const refused = { page: "Failed", ways: 0, due: [], refused: true };
    expect(await look(record(both()))).toEqual({ page: "Due", ways: 2, due: ["USDC", "USDG"], refused: false });
    expect(await look(record(both({ keptTo: project }), { shared: true }))).toEqual({ page: "Due", ways: 2, due: ["USDC", "USDG"], refused: false });
    expect(await look(record(both(), { shared: true }))).toEqual({ page: "Due", ways: 2, due: ["USDC", "USDG"], refused: false });
    expect(await look(record([]))).toEqual({ page: "Due", ways: 0, due: [], refused: false });
    expect(await look(undefined)).toEqual({ page: "NothingAsked", ways: 0, due: [], refused: false });
    expect(await look(record(both()), cardLedgers.map((ledger) => ({ ...ledger, contract: "", startBlock: 0 })))).toMatchObject({ page: "Failed", ways: 0 });
    const slop = publishedTerms.networks[1]?.tokens.find((token) => token.symbol === "SLOP");
    const inSlop = (more: Record<string, unknown> = {}) => way(robinhood, { token: slop?.address, symbol: "SLOP", decimals: 18, amount: `200000000${"0".repeat(12)}`, ...more });
    expect(await look(record([...both(), inSlop()]))).toEqual({ page: "Due", ways: 3, due: ["USDC", "USDG", "SLOP"], refused: false });
    expect(await look(record([], { paid: paid("robinhood-split", { token: slop?.address, amount: `200000000${"0".repeat(12)}` }), outcome: "kept", resolveTransaction: hash }))).toMatchObject({ page: "Recorded", refused: false });
    const wrong: Readonly<Record<string, unknown>> = {
      contract: record([way(base, { contract: publishedTerms.networks[0]?.contract })]),
      otherLedger: record([way(base, { contract: robinhood.contract })]),
      chain: record([way(base, { chainId: 1 })]),
      token: record([way(base, { token: way(robinhood).token })]),
      slop: record([way(robinhood, { token: slop?.address, symbol: "SLOP", decimals: 18 })]),
      slopOnBase: record([inSlop({ ...way(base), token: slop?.address, symbol: "SLOP", decimals: 18 })]),
      slopTwice: record([inSlop(), inSlop()]),
      slopFraction: record([inSlop({ amount: "200000000000000000001" })]),
      slopToBurn: record([inSlop({ keptTo: publishedTerms.burn })]),
      less: record([way(base, { amount: "4999999" })]),
      more: record([way(base, { amount: "5000001" })]),
      recordAmount: record(both(), { amount: "2000000" }),
      twice: record([way(base), way(base)]),
      item: record(both(), { item: cardDepositItem(repositoryId, 8) }),
      otherPull: record(both(), { pullNumber: 8 }),
      unsharedToProject: record(both({ keptTo: project })),
      noPlace: record(both(), { blocked: undefined }),
      sharedToZero: record(both({ keptTo: `0x${"0".repeat(40)}` }), { shared: true }),
      sharedToBurn: record(both({ keptTo: publishedTerms.burn }), { shared: true }),
      sharedToToken: record(both({ keptTo: way(base).token }), { shared: true }),
      sharedToContract: record(both({ keptTo: base.contract }), { shared: true }),
      twoProjects: record([way(base, { keptTo: project }), way(robinhood, { keptTo: `0x${"3".repeat(40)}` })], { shared: true }),
      noShare: record(both(), { shared: undefined }),
      paidAndDue: record(both(), { paid: paid() }),
      paidElsewhere: record([], { paid: paid("base-mainnet") }),
    };
    for (const [name, body] of Object.entries(wrong)) expect(await look(body), name).toEqual(refused);
  });

  // spec/frontend/feePages.md, "The wallet is asked only after a fresh read shows the same amount due, from one saved attempt per item"; spec/frontend/feePages.md, "A deposit is received at canonical inclusion and finished only at finality, and a deposit from the tab blocks another for an hour"
  it("approves exactly US$5, then deposits it, kept to the project", async () => {
    const chain = fakeChain({ atomic: false });
    chain.watch(feeDepositKey(item));
    const { held, fetch } = served({ record: record(both({ keptTo: project }), { shared: true }) });
    const runtime = started(fetch);
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce(crypto.randomUUID(), chain.provider);
      const pay = yield* openPayPage(address, sessionSlots());
      const choice = yield* WalletChoice;
      yield* pay.connect((yield* choice.current()).find((offer) => offer.name === "Payer wallet")?.id ?? 0);
      yield* pay.review();
      yield* pay.pay();
      yield* pay.check("");
      yield* pay.review();
      yield* pay.pay();
      const reopened = yield* openPayPage(address, sessionSlots());
      const saved = [(yield* reopened.shown()).unreadable, (yield* reopened.machine.get()).phase];
      const included = (yield* pay.check("")).evidence;
      chain.finalize();
      held.record = record([], { shared: true, paid: paid() });
      const final = (yield* pay.check("")).evidence;
      return { saved, included, final, page: (yield* state(pay)).page };
    }));
    expect({ ...result, marker: sessionStorage.getItem(depositedKey(item)) !== null }).toEqual({ saved: [false, "Sent"], included: "Received", final: "Finished", page: "Recorded", marker: true });
    expect(chain.mined.map((call) => ({ to: call.to.toLowerCase(), ...decodeFunctionData({ abi: depositAbi, data: call.input as Hex }) }))).toEqual([
      { to: way(base).token?.toLowerCase(), functionName: "approve", args: [base.contract, 5_000_000n] },
      { to: base.contract, functionName: "deposit", args: [item, way(base).token, 5_000_000n, project] },
    ]);
  });

  // spec/frontend/feePages.md, "The wallet is asked only after a fresh read shows the same amount due, from one saved attempt per item"
  it("sends nothing when the record changed after the review", async () => {
    for (const [now, message] of [
      [record([]), "The deposit for this pull request changed."],
      [record(both({ keptTo: project }), { shared: true }), "The deposit for this pull request changed."],
      [record([], { paid: paid() }), "The deposit for this pull request is already recorded."],
    ] as const) {
      const chain = fakeChain({ atomic: false });
      const { held, fetch } = served({ record: record(both()) });
      const exit = await started(fetch).runPromiseExit(Effect.gen(function* () {
        announce(crypto.randomUUID(), chain.provider);
        const pay = yield* openPayPage(address, sessionSlots());
        const choice = yield* WalletChoice;
        yield* pay.connect((yield* choice.current()).filter((offer) => offer.name === "Payer wallet").at(-1)?.id ?? 0);
        yield* pay.review();
        held.record = now;
        yield* pay.pay();
      }));
      expect(Exit.isFailure(exit) ? String(exit.cause) : "sent").toContain(message);
      expect(chain.mined).toEqual([]);
    }
  });

  // spec/frontend/feePages.md, "The card gate's deposit is exactly US$5 in a chain's stablecoin, or the SLOP its ask fixed, kept to the address its ask fixed"
  it("reviews both parts before a prompt, and warns of no gas", async () => {
    const chain = fakeChain({ atomic: false, gas: 0n });
    const held = await open({ record: record(both({ keptTo: project }), { shared: true }) });
    await says("5 USDC on Base");
    await says("5 USDG on Robinhood Chain");
    await says("Acme/Widget #7");
    await says("If your work is merged, all of it comes back to the wallet you paid from.");
    await says("keeps the deposit no sooner than 7 days later");
    await says("A tool that closes pull requests with a maintainer's own account counts as that maintainer.");
    await says("Wait 10 minutes before you pay again.");
    await says("the project gets US$3.75 and Slop Cash gets US$1.25");
    expect(words()).not.toContain("SLOP");
    expect(words()).not.toContain("Solana");
    expect(held.headers).toEqual([]);
    expect(page.getByRole("link", { name: "deposit terms" }).element().getAttribute("href")).toBe("/slopbot/deposit-terms");
    await fits("deposit-due");
    (button("Pay from a wallet").element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("heading", { name: "Pay from a wallet" })).toBeVisible();
    announce(crypto.randomUUID(), chain.provider);
    await userEvent.click(page.getByRole("button", { name: /Payer wallet/u }).last());
    await userEvent.click(button("Review deposit"));
    await says("US$3.75 to the address this project set");
    await says("You need a little ETH on Base for the network fee.");
    await fits("deposit-review");
    expect(chain.seen).not.toContain("eth_sendTransaction");
  });

  // spec/frontend/feePages.md, "The card gate's deposit is exactly US$5 in a chain's stablecoin, or the SLOP its ask fixed, kept to the address its ask fixed"
  it("says Slop Cash keeps a shared deposit and pays later", async () => {
    const chain = fakeChain({ atomic: false });
    await open({ record: record(both(), { shared: true }) });
    await says("If it's kept, Slop Cash keeps it and plans to pay the project US$3.75 of it from its own money. Payouts to projects have not started yet.");
    await userEvent.click(button("Pay from a wallet"));
    await expect.element(page.getByRole("heading", { name: "Pay from a wallet" })).toBeVisible();
    announce(crypto.randomUUID(), chain.provider);
    await userEvent.click(page.getByRole("button", { name: /Payer wallet/u }).last());
    await userEvent.click(button("Review deposit"));
    await says("Slop's fee wallet");
    expect(words()).not.toContain("the address this project set");
    expect(words()).not.toMatch(/\b(earned|owed)\b/u);
  });

  // spec/frontend/feePages.md, "The card gate's deposit is exactly US$5 in a chain's stablecoin, or the SLOP its ask fixed, kept to the address its ask fixed"
  it("says a wallet with too little of the coin cannot pay", async () => {
    const chain = fakeChain({ atomic: false, balance: 4_999_999n });
    await open({ record: record(both()) });
    await says("Slop Cash keeps all of it. The project gets nothing.");
    await userEvent.click(button("Pay from a wallet"));
    await expect.element(page.getByRole("heading", { name: "Pay from a wallet" })).toBeVisible();
    announce(crypto.randomUUID(), chain.provider);
    await userEvent.click(page.getByRole("button", { name: /Payer wallet/u }).last());
    await userEvent.click(button("Review deposit"));
    await says("Your USDC balance on Base is too low for this deposit.");
    expect(chain.seen).not.toContain("eth_sendTransaction");
  });

  // spec/frontend/feePages.md, "Nothing is offered while the deposit is switched off, and a recorded deposit is still shown"
  it.each([
    ["not open", { record: undefined }, "Deposits are not open yet.", true],
    ["nobody asked", { record: undefined }, "Slopbot has not offered a deposit for this pull request.", false],
    ["decided or old", { record: record([]) }, "There is nothing to pay here now.", false],
    ["blocked place", { record: record([], { blocked: true }) }, "US sanctions law stops us from taking or making payments where you are. You can ask the maintainer to trust your account instead.", false],
    ["paid in a blocked place", { record: record([], { blocked: true, paid: paid() }) }, "The deposit is held until this pull request is decided.", false],
    ["held", { record: record([], { paid: paid() }) }, "The deposit is held until this pull request is decided.", false],
    ["due back", { record: record([], { paid: paid(), outcome: "refund_due" }) }, "The deposit is due back to the wallet that paid it.", false],
    ["sent back", { record: record([], { paid: paid("robinhood-split", { token: way(robinhood).token }), outcome: "refunded", resolveTransaction: hash }) }, "The deposit was sent back to the wallet that paid it.", false],
    ["kept with a share", { record: record([], { shared: true, paid: paid(), outcome: "kept", resolveTransaction: hash }) }, "The deposit was kept. Slop Cash plans to pay the project US$3.75 of it. Payouts to projects have not started yet.", false],
    ["kept and split by the contract", { record: record([], { shared: true, paysProject: true, paid: paid(), outcome: "kept", resolveTransaction: hash }) }, "The deposit was kept. The contract pays the project US$3.75 of it and Slop Cash US$1.25.", false],
    ["on hold", { record: record([], { shared: true, onHold: true, paid: paid(), outcome: "kept_due" }) }, "This deposit is on hold. Email hello@slop.cash.", false],
    ["kept without one", { record: record([], { paid: paid(), outcome: "kept", resolveTransaction: hash }) }, "The deposit was kept: it was sent to Slop's fee wallet.", false],
    ["hidden repository", { github: "missing" as const }, "GitHub does not show acme/widget as a public repository", false],
    ["wrong record", { record: record(both(), { amount: "1" }) }, "Do not pay from this page.", false],
  ])("%s: says so, offers no way to pay", async (name, held, text, closed) => {
    await open(held, closed ? cardLedgers.map((ledger) => ({ ...ledger, contract: "", startBlock: 0 })) : published);
    await says(text);
    expect(offers()).toBe(0);
    if (name === "kept with a share") {
      const links = [...document.querySelectorAll("main a")].map((link) => link.getAttribute("href"));
      expect(links.filter((href) => href === `https://basescan.org/tx/${hash}`)).toHaveLength(2);
    }
    await fits(`deposit-${name.replaceAll(" ", "-")}`);
  });

  // spec/frontend/feePages.md, "The card gate's deposit is exactly US$5 in a chain's stablecoin, or the SLOP its ask fixed, kept to the address its ask fixed"
  it("offers a replacing ledger and only shows a closed one", async () => {
    const next = { ...base, ledger: "base-split-2", contract: `0x${"5".repeat(40)}` };
    const ledgers = [{ ...base, closed: true }, next];
    const look = (held: unknown, under = ledgers) => started(served({ record: held }).fetch, under).runPromise(Effect.flatMap(openPayPage(address, sessionSlots()), state));
    expect(await look(record([way(next)]))).toEqual({ page: "Due", ways: 1, due: ["USDC"], refused: false });
    expect(await look(record([way(base)]))).toMatchObject({ page: "Failed", refused: true });
    expect(await look(record([way(next, { ledger: "base-split" })]))).toMatchObject({ page: "Failed", refused: true });
    expect(await look(record([], { paid: paid("base-split"), outcome: "refund_due" }))).toMatchObject({ page: "Recorded", refused: false });
    const old = { ...way(base), minimumAccepted: amount } as Parameters<typeof publishedWay>[1];
    expect(publishedWay(cardFeeTerms(ledgers), old)?.contract).toBe(base.contract);
    const shut = ledgers.map((ledger) => ({ ...ledger, closed: true }));
    await open({ record: record([], { paid: paid("base-split-2"), outcome: "refunded", resolveTransaction: hash }) }, shut);
    await says("Deposits are closed. This page offers no way to pay.");
    await says("The deposit was sent back to the wallet that paid it.");
    expect(offers()).toBe(0);
  });

  // spec/frontend/feePages.md, "The wallet is asked only after a fresh read shows the same amount due, from one saved attempt per item"
  it("sends nothing to a contract closed since its approval", async () => {
    const chain = fakeChain({ atomic: false });
    const next = { ...base, ledger: "base-split-2", contract: `0x${"5".repeat(40)}` };
    const { held, fetch } = served({ record: record([way(base)]) });
    const connected = (pay: FeePay) => Effect.gen(function* () {
      announce(crypto.randomUUID(), chain.provider);
      const choice = yield* WalletChoice;
      yield* pay.connect((yield* choice.current()).filter((offer) => offer.name === "Payer wallet").at(-1)?.id ?? 0);
    });
    await started(fetch).runPromise(Effect.gen(function* () {
      const pay = yield* openPayPage(address, sessionSlots());
      yield* connected(pay);
      yield* pay.review();
      yield* pay.pay();
    }));
    held.record = record([way(next)]);
    const after = await started(fetch, [{ ...base, closed: true }, next]).runPromise(Effect.gen(function* () {
      const pay = yield* openPayPage(address, sessionSlots());
      yield* connected(pay);
      yield* pay.check("");
      const reviewed = (yield* pay.shown()).reviewed?.way.contract;
      const refused = String(yield* Effect.flip(pay.pay()));
      yield* pay.review();
      return { reviewed, refused, next: (yield* pay.shown()).reviewed?.way.contract };
    }));
    expect(after).toMatchObject({ reviewed: base.contract, next: next.contract });
    expect(after.refused).toContain("The deposit for this pull request changed. Nothing was sent.");
    expect(chain.mined.map((call) => decodeFunctionData({ abi: depositAbi, data: call.input as Hex }).functionName)).toEqual(["approve"]);
  });

  it("asks GitHub again when it did not answer", async () => {
    const held = await open({ github: "down", record: record(both()) });
    await says("GitHub did not answer");
    expect(offers()).toBe(0);
    held.github = "found";
    await userEvent.click(button("Try again"));
    await says("5 USDC on Base");
  });
});

describe("Read about deposits only once they are open", () => {
  // spec/frontend/feePages.md, "The card gate's deposit is exactly US$5 in a chain's stablecoin, or the SLOP its ask fixed, kept to the address its ask fixed"
  it.each(["slopbot", "slopbot/maintainer-terms", "privacy"] as const)("/%s names them only when open", async (name) => {
    await render(<RecordTermsPage name={name} deposits={false} />);
    await expect.element(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(words()).not.toMatch(/USDC|USDG|stablecoin/u);
    document.body.replaceChildren();
    await render(<RecordTermsPage name={name} deposits />);
    await says("USDC");
    const opened = words();
    document.body.replaceChildren();
    await render(<RecordTermsPage name={name} />);
    await says(opened);
    expect(words()).not.toMatch(/buyback|burn/u);
    await fits(`open-${name.replace("/", "-")}`);
  });

  it("/slopbot offers both and sends to the maintainer terms for when payouts start", async () => {
    await render(<RecordTermsPage name="slopbot" deposits />);
    await says("save a card or pay a refundable US$5 deposit in USDC or USDG.");
    await says("Stablecoin deposits pay US$3.75 each, with a limit of their own.");
    await says("The maintainer terms cover the limits, the wait and when payouts start.");
    expect(words()).not.toMatch(/SLOP\b/u);
  });

  it("the maintainer terms still say payouts have not started", async () => {
    await render(<RecordTermsPage name="slopbot/maintainer-terms" deposits />);
    await says("Payouts have not started yet. That is so for cards and for stablecoin deposits.");
    await says("Those payouts have not started yet, and there is no start date.");
  });

  it("the maintainer terms' section is Slop Cash's alone", async () => {
    await render(<RecordTermsPage name="slopbot/maintainer-terms" deposits />);
    await says("The same address receives on both chains");
    await says("it costs the contributor nothing and your project gets nothing.");
    await says("Slop Cash provides this. Rowoon Inc. does not, and has no part in it.");
    await says("neither you nor Slop Cash can give it back.");
    await says("at about US$100 a month");
    await says("saved a card or paid a deposit.");
    await says("Deposits not yet kept go back to the contributors");
    await says("Cuba, Iran, North Korea, Syria, or the Crimea, Sevastopol, Donetsk or Luhansk regions of Ukraine");
    await says("By accepting these terms, you confirm that this is not you.");
    await says("It is a fee Slop Cash pays for your project's review work, from its own money.");
    expect(words()).not.toMatch(/never holds|no payout signup|\b(earned|owed)\b/u);
    const section = words().split("Stablecoin deposits").at(-1)?.split("If the repository changes")[0] ?? "";
    expect(section).toContain("AI-assisted review");
    expect(section).not.toMatch(/\b([Ww]e|us|[Oo]ur)\b/u);
  });

  it("the privacy policy says what is looked up for a deposit", async () => {
    await render(<RecordTermsPage name="privacy" deposits />);
    await says("We look up the wallet that pays, and a project's wallet, in a public list on Base.");
    await says("We don't store that.");
  });

  it("the card terms never name a deposit, open or not", async () => {
    await render(<RecordTermsPage name="slopbot/terms" deposits />);
    await says("Card terms for Slopbot");
    expect(words()).not.toMatch(/USDC|USDG|stablecoin|deposit|wallet|crypto/iu);
  });

  it("the deposit terms state the split and what is not guaranteed", async () => {
    await render(<RecordTermsPage name="slopbot/deposit-terms" deposits />);
    for (const text of [
      "Slop Cash provides this deposit. Rowoon Inc. does not",
      "US$5 in USDC on Base or USDG on Robinhood Chain",
      "at least 7 days after the notice",
      "A kept deposit is final. We can't refund it, even if a maintainer waives it or merges the work later.",
      "we pay it a fee for its review work from our own money. The fee is 75% of the deposit, which is US$3.75, and we keep US$1.25.",
      "Half of what Slop Cash keeps from deposits, after any project's part, goes to buying SLOP, and half of the SLOP bought is burned.",
      "Cuba, Iran, North Korea, Syria, or the Crimea, Sevastopol, Donetsk or Luhansk regions of Ukraine",
      "By paying, you confirm that none of this is you.",
      "those payouts have not started yet",
      "Nothing about that is guaranteed",
      "You pay the network fee to send it.",
      "45 days",
      "If it came back because nobody decided within 30 days, a later rejection costs you nothing.",
      "A tool that acts with a maintainer's own account counts as that maintainer.",
      "still not settled 42 days after Slopbot's request",
      "stop new deposits, or name new keys. They can't send it anywhere else.",
      "The version published when you pay",
      "AI-assisted review, not an independent audit",
    ]) await says(text);
    expect(words()).not.toContain("Deposits are not open yet.");
    await fits("deposit-terms");
    document.body.replaceChildren();
    await render(<RecordTermsPage name="slopbot/deposit-terms" deposits={false} />);
    await says("Deposits are not open yet.");
  });
});
