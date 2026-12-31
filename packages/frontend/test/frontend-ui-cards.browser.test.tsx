// spec/slopbot/cardPages.md, "Story: Save a card, see what it paid, and run the gate from the site"; spec/backend/privateReportSetup.md, "Story: Switch private reports from Slopbot's setup"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { cardTerms, maintainerTerms } from "../src/screens/cards/terms.ts";
import { accessible, at, named, shown, signIn, signOut, site, tabTo } from "./support/ui/browser.ts";
import type { Target } from "./support/ui/protocol.ts";

const mona = { id: 2401, login: "octo-mona" } as const;
const ada = { id: 2402, login: "octo-ada" } as const;
const eve = { id: 2403, login: "octo-eve" } as const;
const repositoryId = 7501;
const repository = `${mona.login}/card-kit`;
const cardPath = (number: number) => `/slopbot/card/${repository}/${String(number)}`;
const setupPath = `/slopbot/setup?repo=${encodeURIComponent(repository)}`;
const hour = 3_600_000;
const day = 24 * hour;
const from = (ms: number) => new Date(Date.now() + ms).toISOString();
const continueButton = named("button", "Continue to Stripe");
const agreeBox = named("checkbox", "I agree that Rowoon Inc., which provides this service under license from Slop Cash", { exact: false });
const notOn: Target = { text: "Saving a card is not on yet." };
const pictures = import.meta.env.VITE_CARD_PICTURES as string | undefined;

async function picture(name: string) {
  if (pictures) await site.picture(`${pictures}/${name}.png`);
}

async function phone(name: string) {
  await site.view(320, 800, true);
  await accessible();
  await picture(`${name}-320`);
  await site.view(1280, 900, true);
}

const gate = (enabled = 1) => site.sql("INSERT INTO card_repositories (repository_id, installation_id, owner, repo, enabled, enabled_since, enabled_by, updated_at) VALUES (?, 81, ?, 'card-kit', ?, ?, ?, ?)", repositoryId, mona.login, enabled, from(-30 * day), mona.id, from(-30 * day));

const ask = (number: number, author: { readonly id: number; readonly login: string }, state: "asked" | "carded" | "closed" | "settled" = "asked", closeIn = 20 * hour, amount = 500, told = 0) =>
  site.sql("INSERT INTO card_asks (repository_id, pull_number, author_id, author_login, asked_at, close_at, comment_id, state, mode, amount_minor, share_told) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'live', ?, ?)", repositoryId, number, author.id, author.login, from(-4 * day), from(closeIn), 9000 + number, state, amount, told);

const facts = (createdDaysAgo: number, people: number) =>
  site.sql("INSERT INTO card_earnings (repository_id, owner_id, repository_created_at, outside_people, checked_at) VALUES (?, ?, ?, ?, ?)", repositoryId, mona.id, from(-createdDaysAgo * day), people, from(-hour));

const share = (number: number, minor: number, readyIn: number) =>
  site.sql("INSERT INTO card_shares (repository_id, pull_number, mode, gross_minor, fee_minor, share_minor, state, month, recorded_at, ready_at) VALUES (?, ?, 'live', 500, 45, ?, 'waiting', ?, ?, ?)", repositoryId, number, minor, from(0).slice(0, 7), from(-hour), from(readyIn));

const holder = (person: { readonly id: number }, state: "active" | "failed" | "blocked" | "removed") =>
  site.sql("INSERT INTO card_holders (github_id, customer_ref, method_ref, fingerprint, test_mode, terms_version, agreed_at, state) VALUES (?, ?, ?, ?, 0, '2026-12-23', ?, ?)", person.id, `cus_${String(person.id)}`, `pm_${String(person.id)}`, `fp_${String(person.id)}`, from(-5 * day), state);

const notice = (number: number, author: { readonly id: number }, outcome: "confirmed" | "waived" = "confirmed") =>
  site.sql("INSERT INTO card_rejections (repository_id, pull_number, author_id, closed_by_id, closed_at, due_at, confirmed_at, outcome) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", repositoryId, number, author.id, mona.id, from(-day), from(2 * day), from(-day), outcome);

const charge = (number: number, author: { readonly id: number }, state: "paid" | "failed" | "refunded" | "disputed", ago = day, amount = 500) =>
  site.sql("INSERT INTO card_charges (repository_id, pull_number, github_id, amount_minor, mode, payment_ref, state, created_at, updated_at, disputed_at) VALUES (?, ?, ?, ?, 'live', ?, ?, ?, ?, ?)", repositoryId, number, author.id, amount, `pi_${String(number)}`, state, from(-ago), from(-ago), state === "disputed" ? from(-ago) : null);

beforeEach(async () => {
  await site.start();
  // spec/frontend/referralSettings.md, "A member without a name gets their GitHub login as the name"
  await site.allow("^failed POST /api/v1/referrals/code net::ERR_ABORTED$");
  for (const person of [mona, ada, eve]) await site.user(person.id, person.login);
  await site.repository({ id: repositoryId, owner: mona.login, name: "card-kit", fork: false, archived: false, license: "MIT", files: {} });
  await site.installation({ id: 81, account: mona.login, repositories: [repository] });
  await site.permission(repository, mona.login, "admin");
  await site.sql("INSERT INTO slopbot_installations (installation_id, account_id, account_login, account_type, created_at, source_updated_at) VALUES (81, ?, ?, 'User', ?, 1)", mona.id, mona.login, from(-30 * day));
});

afterEach(async () => {
  expect(await site.diagnostics()).toEqual({ console: [], failed: [] });
});

afterAll(() => site.stop());

describe("Save a card for a pull request", () => {
  // spec/slopbot/cardPages.md, "The site passes on only the signed-in member's own ID, and is plainly not on without the card service"
  it("reads not on without the service and with it off, and leaves Settings as it was", async () => {
    await signIn(ada.login, cardPath(1));
    await shown(notOn).toMatchObject({ visible: true });
    await accessible();
    await picture("card-not-on");
    await site.cards("off");
    await site.open(cardPath(1));
    await shown(notOn).toMatchObject({ visible: true });
    await site.open(setupPath);
    await shown({ text: "The card gate is not on yet." }).toMatchObject({ visible: true });
    await site.open("/account");
    await shown(named("heading", "Settings", { level: 1 })).toMatchObject({ visible: true });
    await expect.poll(async () => (await site.answered()).filter((entry) => entry.path === "/api/v1/slopbot-cards/card").length, { timeout: 30_000 }).toBeGreaterThan(0);
    expect(await site.read(named("heading", "Card for Slopbot"))).toMatchObject({ visible: false });
  });

  // spec/slopbot/cardPages.md, "The card page sends only the author of a standing ask to Stripe, and says what the service knows now"
  it("takes a signed-out author to sign-in, then to Stripe by keyboard, and believes only the service on return", async () => {
    await site.cards("live");
    await gate();
    await ask(1, ada);
    await site.open(cardPath(1));
    await shown({ text: "Sign in with the GitHub account that opened the pull request." }).toMatchObject({ visible: true });
    expect((await site.sent()).filter((entry) => entry.path.startsWith("/api/v1/slopbot-cards"))).toEqual([]);
    await accessible();
    await picture("card-signed-out");

    await signIn(ada.login, cardPath(1));
    await shown(continueButton).toMatchObject({ visible: true });
    await shown({ text: "If a maintainer closes it without using it, you pay $5." }).toMatchObject({ visible: true });
    expect(await site.read({ text: "The project gets part of that." })).toMatchObject({ visible: false });
    expect(await site.read({ text: "pull requests that needed a card." })).toMatchObject({ visible: false });
    await shown({ text: "3 days before any charge" }).toMatchObject({ visible: true });
    await shown({ text: "Saving a card also brings back your other pull requests that closed for lack of one." }).toMatchObject({ visible: true });
    await shown({ text: "This service is provided by Rowoon Inc. under license from Slop Cash." }).toMatchObject({ visible: true });
    await accessible();
    await picture("card-author");
    expect((await site.read(named("link", "Read the card terms"))).visible).toBe(true);
    await phone("card-author");
    await site.click(named("link", "card terms", { within: named("main"), exact: true }));
    await at("/slopbot/terms");
    await site.open(cardPath(1));
    await shown(continueButton).toMatchObject({ visible: true });

    await site.click(continueButton);
    await shown({ text: "Tick the box to continue." }).toMatchObject({ visible: true });
    expect((await site.sent()).filter((entry) => entry.path.endsWith("/start"))).toEqual([]);
    await site.click(agreeBox);
    await tabTo("Continue to Stripe");
    await site.press("Enter");
    await expect.poll(() => site.where(), { timeout: 30_000 }).toMatch(/^https:\/\/checkout\.stripe\.com\//u);

    await site.open(`${cardPath(1)}?card=saved`);
    await shown({ text: "Stripe has not told us about your card yet." }).toMatchObject({ visible: true });
    await accessible();
    await picture("card-returned-checking");
    expect((await site.finishCard("fp-ada")).status).toBe(200);
    await site.click(named("button", "Check again"));
    await shown({ text: "Your card is saved." }).toMatchObject({ visible: true });
    await picture("card-saved");
    expect(await site.sql("SELECT github_id, state, terms_version FROM card_holders")).toEqual([{ github_id: ada.id, state: "active", terms_version: cardTerms.version }]);
  });

  // spec/cards/shares.md, "The contributor is told of the share on the ask, only when the repository earns"; spec/cards/shares.md, "A contributor sees how often the project merges, from five decided pull requests on"
  it("says the project gets part and how often it merges only when that is so, at the price of the ask", async () => {
    await site.cards("live");
    await gate();
    await ask(1, ada, "asked", 20 * hour, 500, 1);
    await ask(2, ada, "asked", 20 * hour, 200);
    await holder(eve, "active");
    for (let number = 11; number <= 30; number += 1) {
      await ask(number, eve, "settled");
      if (number <= 24) await site.sql("UPDATE card_asks SET merged_at = ? WHERE pull_number = ?", from(-day), number);
      else await notice(number, eve);
    }
    await signIn(ada.login, cardPath(1));
    await shown({ text: "you pay $5. The project gets part of that." }).toMatchObject({ visible: true });
    await shown({ text: "Merged 14 of the last 20 pull requests that needed a card." }).toMatchObject({ visible: true });
    await accessible();
    await picture("card-shared");
    await phone("card-shared");
    await site.open(cardPath(2));
    await shown({ text: "If a maintainer closes it without using it, you pay $2 for this one, and $5 for each later one." }).toMatchObject({ visible: true });
    await shown({ text: "may charge this card up to $5 for each pull request" }).toMatchObject({ visible: true });
    expect(await site.read({ text: "The project gets part of that." })).toMatchObject({ visible: false });
    await holder(ada, "active");
    await site.open(cardPath(1));
    await shown({ text: "Your card is saved." }).toMatchObject({ visible: true });
    await shown({ text: "you pay $5. The project gets part of that." }).toMatchObject({ visible: true });
    await shown({ text: "Merged 14 of the last 20 pull requests that needed a card." }).toMatchObject({ visible: true });
    await accessible();
    await picture("card-saved-shared");
    await phone("card-saved-shared");
    await site.open(cardPath(2));
    await shown({ text: "If a maintainer closes it without using it, you pay $2." }).toMatchObject({ visible: true });
    await site.click(named("button", "Replace card"));
    await shown({ text: "you pay $2 for this one, and $5 for each later one." }).toMatchObject({ visible: true });
  });

  // spec/slopbot/cardPages.md, "The card page sends only the author of a standing ask to Stripe, and says what the service knows now"
  it("gives another member nothing to save, whatever the address claims", async () => {
    await site.cards("live");
    await gate();
    await ask(1, ada);
    await signIn(eve.login, `${cardPath(1)}?card=saved`);
    await shown({ text: `There is nothing to save here for @${eve.login}.` }).toMatchObject({ visible: true });
    expect(await site.read(continueButton)).toMatchObject({ visible: false });
    await accessible();
    await picture("card-wrong-member");
  });

  // spec/slopbot/cardPages.md, "The card page sends only the author of a standing ask to Stripe, and says what the service knows now"
  it("says a refused card needs another, and leaves Stripe's back link harmless", async () => {
    await site.cards("live");
    await gate();
    await ask(1, ada, "closed", -hour);
    for (const id of [3001, 3002, 3003]) await site.sql("INSERT INTO card_consents (consent_id, github_id, repository_id, pull_number, terms_version, agreed_at, test_mode, result, fingerprint) VALUES (?, ?, ?, 1, '2026-12-23', ?, 0, 'saved', 'fp-shared')", crypto.randomUUID(), id, repositoryId, from(-day));
    await signIn(ada.login, `${cardPath(1)}?card=back`);
    await shown({ text: "You left Stripe without saving a card." }).toMatchObject({ visible: true });
    await shown({ text: "If this pull request closed for lack of a card, saving one reopens it." }).toMatchObject({ visible: true });
    await site.click(agreeBox);
    await site.click(continueButton);
    await expect.poll(() => site.where(), { timeout: 30_000 }).toMatch(/^https:\/\/checkout\.stripe\.com\//u);
    expect((await site.finishCard("fp-shared")).status).toBe(200);
    await site.open(`${cardPath(1)}?card=saved`);
    await shown({ text: "That card can't be used here." }).toMatchObject({ visible: true });
    await shown(continueButton).toMatchObject({ visible: true });
    await accessible();
    await picture("card-declined");
  });

  // spec/slopbot/cardPages.md, "The card page sends only the author of a standing ask to Stripe, and says what the service knows now"
  it.each(["failed", "blocked"] as const)("sends a %s account to the help address, with no way on", async (state) => {
    await site.cards("live");
    await gate();
    await ask(1, ada);
    await holder(ada, state);
    await signIn(ada.login, cardPath(1));
    await shown({ text: "This account can't save a card right now." }).toMatchObject({ visible: true });
    expect(await site.read(named("link", "hello@slop.cash", { within: named("main") }))).toMatchObject({ visible: true });
    expect(await site.read(continueButton)).toMatchObject({ visible: false });
    await accessible();
    await picture(`card-${state}`);
  });
});

describe("Open the card page from a listed place", () => {
  // spec/slopbot/cardPages.md, "The card page sends only the author of a standing ask to Stripe, and says what the service knows now"; spec/cards/places.md, "A payment is refused from a listed country or a listed region of Ukraine, and an unknown place is allowed"
  it("says that sanctions law stops the payment and offers no way to Stripe, then offers it from elsewhere", async () => {
    await site.cards("live");
    await gate();
    await ask(1, ada);
    await site.visitFrom("UA", "43");
    await signIn(ada.login, cardPath(1));
    await shown({ text: "US sanctions law stops us from taking or making payments where you are. You can ask the maintainer to trust your account instead." }).toMatchObject({ visible: true });
    expect(await site.read(continueButton)).toMatchObject({ visible: false });
    await accessible();
    await picture("card-place");
    await phone("card-place");
    await site.visitFrom("UA", "30");
    await site.open(cardPath(1));
    await shown(continueButton).toMatchObject({ visible: true });
    await site.visitFrom("CU");
    await site.allow("403");
    await site.click(agreeBox);
    await site.click(continueButton);
    await shown(named("alert")).toMatchObject({ visible: true });
    await shown({ text: "US sanctions law stops us from taking or making payments where you are." }).toMatchObject({ visible: true });
    expect(await site.where()).toContain(cardPath(1));
    expect(await site.sql("SELECT count(*) AS n FROM card_consents")).toEqual([{ n: 0 }]);
    await site.visitFrom("US");
  });

  // spec/slopbot/cardPages.md, "A person with a saved card can replace it without removing it first"
  it("still shows a saved card, and offers no replacement", async () => {
    await site.cards("live");
    await gate();
    await ask(6, ada, "carded");
    await holder(ada, "active");
    await site.visitFrom("IR");
    await signIn(ada.login, cardPath(6));
    await shown({ text: "Your card is saved." }).toMatchObject({ visible: true });
    expect(await site.read(named("button", "Replace card"))).toMatchObject({ visible: false });
    await site.visitFrom("US");
  });
});

describe("Replace a saved card", () => {
  // spec/slopbot/cardPages.md, "A person with a saved card can replace it without removing it first"
  it("goes from Settings to Stripe for a pull request in its notice, and keeps the old card until the new one is saved", async () => {
    await site.cards("live");
    await gate();
    await ask(6, ada, "settled");
    await notice(6, ada);
    await holder(ada, "active");
    await signIn(ada.login, "/account");
    await site.click(named("link", "Replace card"));
    await at(cardPath(6));
    await shown({ text: "Your card is saved." }).toMatchObject({ visible: true });
    expect(await site.read(continueButton)).toMatchObject({ visible: false });
    await site.click(named("button", "Replace card"));
    await shown({ text: "Your saved card stays until the new one is saved." }).toMatchObject({ visible: true });
    await shown({ text: "If a maintainer closes it without using it, you pay $5." }).toMatchObject({ visible: true });
    await accessible();
    await picture("card-replace");
    await phone("card-replace");
    await site.click(agreeBox);
    await site.click(continueButton);
    await expect.poll(() => site.where(), { timeout: 30_000 }).toMatch(/^https:\/\/checkout\.stripe\.com\//u);

    await site.open(`${cardPath(6)}?card=back`);
    await shown({ text: "Your card is saved." }).toMatchObject({ visible: true });
    await site.open(`${cardPath(6)}?card=saved`);
    await shown({ text: "Stripe has not told us about your card yet." }).toMatchObject({ visible: true });
    expect((await site.finishCard("fp-ada-new")).status).toBe(200);
    await site.click(named("button", "Check again"));
    await shown({ text: "Your card is saved." }).toMatchObject({ visible: true });
    expect(await site.sql("SELECT state, fingerprint FROM card_holders")).toEqual([{ state: "active", fingerprint: "fp-ada-new" }]);
  });

  // spec/slopbot/cardPages.md, "A person with a saved card can replace it without removing it first"
  it("says the earlier card stands when the new one cannot be used", async () => {
    await site.cards("live");
    await gate();
    await ask(6, ada, "carded");
    await holder(ada, "active");
    for (const id of [3001, 3002, 3003]) await site.sql("INSERT INTO card_consents (consent_id, github_id, repository_id, pull_number, terms_version, agreed_at, test_mode, result, fingerprint) VALUES (?, ?, ?, 6, '2026-12-23', ?, 0, 'saved', 'fp-shared')", crypto.randomUUID(), id, repositoryId, from(-day));
    await signIn(ada.login, cardPath(6));
    await site.click(named("button", "Replace card"));
    await site.click(agreeBox);
    await site.click(continueButton);
    await expect.poll(() => site.where(), { timeout: 30_000 }).toMatch(/^https:\/\/checkout\.stripe\.com\//u);
    expect((await site.finishCard("fp-shared")).status).toBe(200);
    await site.open(`${cardPath(6)}?card=saved`);
    await shown({ text: "That card can't be used here. Your earlier card is still saved." }).toMatchObject({ visible: true });
    await accessible();
    expect(await site.sql("SELECT state, fingerprint FROM card_holders")).toEqual([{ state: "active", fingerprint: `fp_${String(ada.id)}` }]);
  });

  // spec/slopbot/cardPages.md, "The card page sends only the author of a standing ask to Stripe, and says what the service knows now"
  it("tells a person whose sign-in ran out at Stripe to sign in to see their card, and keeps where they were", async () => {
    await site.cards("live");
    await site.open(`${cardPath(1)}?card=saved`);
    await shown({ text: "Your sign-in ran out while you were at Stripe. Sign in again to see if your card was saved." }).toMatchObject({ visible: true });
    await accessible();
  });
});

describe("Read what a saved card can be charged", () => {
  // spec/slopbot/cardPages.md, "Story: Save a card, see what it paid, and run the gate from the site"
  it("states the provider, the charge, the refunds and the version that a consent records, and leads to what is kept", async () => {
    await site.open("/slopbot/terms");
    await shown(named("heading", "Card terms for Slopbot", { level: 1 })).toMatchObject({ visible: true });
    for (const text of [
      `Terms version ${cardTerms.version}`,
      "Rowoon Inc. provides the card service for Slopbot under license from Slop Cash.",
      "If a maintainer rejects it, you pay $5 once, after at least 3 days' notice.",
      "US$5.00 for each rejected pull request.",
      "The project may get part of the charge. The card page tells you when it does.",
      "it stays at US$2.00",
      "Card income is not part of the SLOP buyback.",
      "Ask within 60 days and you get it back in full",
      "Your card statement should say SLOP CASH* SLOPBOT.",
      "You have no saved card when the notice ends.",
      "Slopbot asks for a card again on your open pull requests that need one, and you have a new 24 hours.",
      "until every such rejection is withdrawn",
      "If your bank only wants you to approve the payment",
      "If your bank only asks us about a charge, we refund it right away",
      "US sanctions law stops us from taking a payment from Cuba, Iran, North Korea, Syria, or the Crimea, Sevastopol, Donetsk or Luhansk regions of Ukraine.",
      "We also refuse a card that a bank in Cuba, Iran, North Korea or Syria issued",
      "Stripe emails you a receipt for each charge",
      "If we refund the charge, the same receipt shows it.",
    ]) await shown({ text }).toMatchObject({ visible: true });
    expect(await site.read({ text: "none of the money" })).toMatchObject({ visible: false });
    await accessible();
    await picture("terms");
    await phone("terms");
    await site.click(named("link", "privacy policy", { exact: true }));
    await at("/privacy");
    await shown(named("heading", "Card service: what we store, and why")).toMatchObject({ visible: true });
    await shown({ text: "who accepted the maintainer terms" }).toMatchObject({ visible: true });
    await shown({ text: "hand it back to Stripe, which emails you the receipt. We don't store it." }).toMatchObject({ visible: true });
    await shown({ text: "We never see or store your card number" }).toMatchObject({ visible: true });
    await accessible();
    await picture("privacy");
    await phone("privacy");
  });
});

describe("Read what a project gets", () => {
  // spec/cards/shares.md, "Story: Record a project's share of a rejection its contributor paid for"
  it("states the split, the limits and that no payout has started, under the version an opt-in records", async () => {
    await site.open("/slopbot/maintainer-terms");
    await shown(named("heading", "Maintainer terms for Slopbot", { level: 1 })).toMatchObject({ visible: true });
    for (const text of [
      `Terms version ${maintainerTerms.version}`,
      "Payouts have not started yet.",
      "Your project gets 75% of what is left of a US$5.00 charge after Stripe's fee.",
      "US$100 a month",
      "Each share waits 60 days",
      "US$25",
      "Two disputed charges in 90 days",
      "the United States, Canada, the United Kingdom, the European Economic Area and Switzerland",
      "Rowoon Inc. will make the payouts",
      "We have no plan yet for other places.",
      "unless the contributor has disputed it",
      "If you waive the charge after rejecting a pull request, it still counts as not merged, unless you merge it later.",
      "Charges already made can still add their share.",
      "stay with the repository",
    ]) await shown({ text }).toMatchObject({ visible: true });
    await shown(named("heading", "Where we plan to pay")).toMatchObject({ visible: true });
    await accessible();
    await picture("maintainer-terms");
    await phone("maintainer-terms");
    await site.click(named("link", "card terms", { exact: true }));
    await at("/slopbot/terms");
  });
});

describe("See and remove a saved card in Settings", () => {
  // spec/slopbot/cardPages.md, "Settings shows the saved card, its charges and one refund, and warns before a removal that would lock the person out"
  it("lists the notice and the charge, refunds once, and warns before a removal that locks the person out", async () => {
    await site.cards("live");
    await gate();
    await ask(4, ada, "settled");
    await charge(4, ada, "paid", 3 * day);
    await ask(3, ada, "settled", -hour, 200);
    await notice(3, ada, "waived");
    await charge(3, ada, "refunded", 9 * day, 200);
    await ask(5, ada, "carded");
    await notice(5, ada);
    await ask(6, ada, "carded", hour, 200);
    await notice(6, ada);
    await holder(ada, "active");
    await signIn(ada.login, "/account");
    const section = named("region", "Card for Slopbot");
    await shown(named("heading", "Card for Slopbot")).toMatchObject({ visible: true });
    await shown({ text: "A card is saved with Stripe since" }).toMatchObject({ visible: true });
    await shown(named("link", `${repository}#4`)).toMatchObject({ visible: true });
    await shown(named("link", `${repository}#5`)).toMatchObject({ visible: true });
    await shown({ text: "$5.00" }).toMatchObject({ visible: true });
    await shown({ text: "$2.00" }).toMatchObject({ visible: true });
    await shown(named("heading", "To be charged")).toMatchObject({ visible: true });
    await shown({ text: "$5 to be charged after" }).toMatchObject({ visible: true });
    await shown({ text: "$2 to be charged after" }).toMatchObject({ visible: true });
    await accessible();
    await site.reveal(section);
    await picture("settings");
    await phone("settings");

    await site.click(named("button", "Get a refund"));
    await shown({ text: "You asked for your first charge back." }).toMatchObject({ visible: true });
    expect(await site.read(named("button", "Get a refund"))).toMatchObject({ visible: false });

    await site.click(named("button", "Remove card"));
    const dialog = named("alertdialog", "Remove your card?");
    await shown(dialog).toMatchObject({ visible: true });
    await shown({ text: "you can't use cards with Slopbot again unless every one of those rejections is withdrawn, or Slop Cash clears it", within: dialog }).toMatchObject({ visible: true });
    await picture("settings-remove");
    await site.click(named("button", "Keep card"));
    expect(await site.sql("SELECT state FROM card_holders")).toEqual([{ state: "active" }]);
    await site.click(named("button", "Remove card"));
    await site.click(named("button", "Remove card", { within: dialog }));
    await expect.poll(async () => (await site.read(named("button", "Remove card"))).visible, { timeout: 30_000 }).toBe(false);
    expect(await site.sql("SELECT state FROM card_holders WHERE state = 'active'")).toEqual([]);
  });
});

describe("Run the card gate on a repository", () => {
  // spec/slopbot/cardPages.md, "Every setup action needs write access now, and a waive counts before Slopbot has said so on GitHub"
  it("refuses a member without write access and shows them nothing", async () => {
    await site.cards("live");
    await gate();
    await ask(1, ada);
    await site.permission(repository, eve.login, "read");
    await site.allow("404");
    await signIn(eve.login, setupPath);
    await shown(named("button", "Retry")).toMatchObject({ visible: true });
    expect(await site.read({ text: ada.login })).toMatchObject({ visible: false });
    expect(await site.read(named("button", "Turn off"))).toMatchObject({ visible: false });
    await accessible();
    await picture("setup-no-access");
  });

  // spec/slopbot/cardPages.md, "Every setup action needs write access now, and a waive counts before Slopbot has said so on GitHub"; spec/slopbot/cardPages.md, "Setup offers Sloperator once the gate is on, and says what a close costs"
  it("turns the gate on, trusts a person, waives a notice that Slopbot could not announce, and turns off", async () => {
    await site.cards("live");
    await signIn(mona.login, "/slopbot/setup?src=x-slopbot");
    await shown(named("link", "Install Slopbot on GitHub")).toMatchObject({ visible: true });
    await accessible();
    await shown(named("combobox", "GitHub repository")).toMatchObject({ visible: true });
    await site.select(named("combobox", "GitHub repository"), repository);
    await site.click(named("button", "Open repository"));
    await at(setupPath.replace("?", "?src=x-slopbot&"));
    await shown({ text: "Off. Nobody is asked for a card on this repository." }).toMatchObject({ visible: true });
    expect(await site.read(named("link", "Get Sloperator"))).toMatchObject({ visible: false });
    await picture("setup-off");
    await tabTo("Turn on");
    await site.press("Enter");
    await shown({ text: "Turned on for new pull requests." }).toMatchObject({ visible: true });
    await shown(named("link", "Get Sloperator")).toMatchObject({ visible: true, href: "https://slop.cash/go/slopbot-setup/sloperator" });
    await shown({ text: "that counts as you rejecting it, and the contributor may pay." }).toMatchObject({ visible: true });
    expect(await site.sql("SELECT enabled, enabled_by, source FROM card_repositories")).toEqual([{ enabled: 1, enabled_by: mona.id, source: "x-slopbot" }]);

    await site.fill(named("textbox", "GitHub login"), "nobody-here");
    await site.allow("404");
    await site.click(named("button", "Trust this person"));
    await shown({ text: "GitHub has no person with that login." }).toMatchObject({ visible: true });
    await site.fill(named("textbox", "GitHub login"), `@${eve.login}`);
    await site.click(named("button", "Trust this person"));
    await shown({ text: `${eve.login} is trusted here.` }).toMatchObject({ visible: true });
    await shown(named("button", `Remove ${eve.login}`)).toMatchObject({ visible: true });

    await ask(5, ada, "carded");
    await notice(5, ada);
    await ask(6, eve, "closed", -hour);
    await ask(7, ada, "carded", hour, 200);
    await notice(7, ada);
    await site.open(setupPath);
    await shown({ text: "Closed, $5 to be charged after" }).toMatchObject({ visible: true });
    await shown({ text: "Closed, $2 to be charged after" }).toMatchObject({ visible: true });
    await shown({ text: "A job that uses a person's own token looks like that person rejecting the work." }).toMatchObject({ visible: true });
    await accessible();
    await picture("setup-on");
    await phone("setup-on");
    await site.click(named("button", "Waive #5"));
    await shown({ text: "Waived #5." }).toMatchObject({ visible: true });
    await shown({ text: "Slopbot could not update the pull request on GitHub yet." }).toMatchObject({ visible: true });
    expect(await site.sql("SELECT outcome FROM card_rejections ORDER BY pull_number")).toEqual([{ outcome: "waived" }, { outcome: "confirmed" }]);
    expect(await site.read(named("button", "Waive #5"))).toMatchObject({ visible: false });
    await picture("setup-waived");

    await site.click(named("button", `Remove ${eve.login}`));
    await shown({ text: `${eve.login} is no longer trusted here.` }).toMatchObject({ visible: true });
    await site.click(named("button", "Turn off"));
    await shown({ text: "Turned off. Nothing more is asked or charged here." }).toMatchObject({ visible: true });
    expect(await site.sql("SELECT enabled FROM card_repositories")).toEqual([{ enabled: 0 }]);
    expect(await site.read(named("link", "Get Sloperator"))).toMatchObject({ visible: false });
  });

  const statusOf = (text: string) => shown({ text, within: named("region", "Get paid for rejected pull requests") });

  // spec/slopbot/cardPages.md, "Setup shows whether a repository earns, and its admin turns the share on"
  it("turns the share on once an admin accepts the maintainer terms, and shows what waits and what is ready", async () => {
    await site.cards("live");
    await gate();
    await facts(400, 3);
    await signIn(mona.login, setupPath);
    await shown(named("heading", "Get paid for rejected pull requests")).toMatchObject({ visible: true });
    await statusOf("Payouts have not started yet.").toMatchObject({ visible: true });
    const start = named("button", "Start earning");
    await shown(start).toMatchObject({ visible: true });
    await accessible();
    await picture("setup-earn-offer");
    await phone("setup-earn-offer");
    await site.click(start);
    await shown({ text: "Tick the box to continue." }).toMatchObject({ visible: true });
    expect(await site.sql("SELECT opted_in_by FROM card_earnings")).toEqual([{ opted_in_by: null }]);
    await site.click(named("checkbox", "I accept the maintainer terms", { exact: false }));
    await tabTo("Start earning");
    await site.press("Enter");
    await statusOf("$0.00 waiting").toMatchObject({ visible: true });
    await statusOf("$0.00 ready").toMatchObject({ visible: true });
    expect(await site.read(start)).toMatchObject({ visible: false });
    expect(await site.sql("SELECT opted_in_by, terms_version FROM card_earnings")).toEqual([{ opted_in_by: mona.id, terms_version: maintainerTerms.version }]);

    await share(41, 341, 9 * day);
    await share(42, 336, -day);
    await site.open(setupPath);
    await statusOf("$3.41 waiting").toMatchObject({ visible: true });
    await statusOf("$3.36 ready").toMatchObject({ visible: true });
    await statusOf("$6.77 of $100.00 this month").toMatchObject({ visible: true });
    await accessible();
    await picture("setup-earns");
    await phone("setup-earns");
  });

  const optedIn = (version: string = maintainerTerms.version) => site.sql("UPDATE card_earnings SET opted_in_by = ?, opted_in_at = ?, terms_version = ?", mona.id, from(-20 * day), version);
  const taxForm = "We need a tax form before the next payout. Email hello@slop.cash and we'll send you the right one.";

  const paidThisYear = (person: number, micro: number) => site.sql("INSERT INTO payee_payments (rail, payment, person_id, repository_id, amount_micro, paid_at) VALUES ('base', 'before', ?, 7, ?, ?)", person, micro, from(0));

  // spec/cards/payouts.md, "The setup page names the payee, and says what waits, what is on its way and what was paid"
  it("accepts new terms without naming anyone, names who is paid, says a tax form is needed and must not be emailed, and stops paying them", async () => {
    await site.cards("paying");
    await gate();
    await facts(400, 3);
    await optedIn("2026-12-24");
    await share(61, 1500, -day);
    await share(62, 1500, -day);
    await signIn(mona.login, setupPath);
    await statusOf("Nobody is named yet.").toMatchObject({ visible: true });
    expect(await site.read({ text: "Payouts have not started yet. Until they do" })).toMatchObject({ visible: false });
    await accessible();
    await picture("setup-new-terms");
    await phone("setup-new-terms");
    await shown(named("checkbox", "I accept the maintainer terms", { exact: false })).toMatchObject({ visible: true });
    await tabTo("Accept the new terms");
    await site.press("Enter");
    await shown({ text: "The new terms are accepted." }).toMatchObject({ visible: true });
    expect(await site.read(named("button", "Accept the new terms"))).toMatchObject({ visible: false });
    expect(await site.sql("SELECT terms_version FROM card_earnings")).toEqual([{ terms_version: maintainerTerms.version }]);
    expect(await site.sql("SELECT github_id FROM card_payees")).toEqual([]);
    await site.sql("UPDATE card_earnings SET opted_in_by = ?", ada.id);
    await tabTo("Take over the share");
    await site.press("Enter");
    await shown({ text: "Save the wallet again and name the payee again if you have them, so they are in your name too." }).toMatchObject({ visible: true });
    expect(await site.sql("SELECT opted_in_by FROM card_earnings")).toEqual([{ opted_in_by: mona.id }]);
    await picture("setup-payee-none");
    await site.fill(named("textbox", "GitHub login of who is paid"), ada.login);
    await tabTo("Save who is paid");
    await site.press("Enter");
    await shown({ text: `${ada.login} is named.` }).toMatchObject({ visible: true });
    await statusOf("Bank details needed").toMatchObject({ visible: true });
    expect(await site.read({ text: "tax form" })).toMatchObject({ visible: false });
    await paidThisYear(ada.id, 1_970_000_000);
    await site.open(setupPath);
    await statusOf(taxForm).toMatchObject({ visible: true });
    await statusOf("Don't email the filled-in form or any tax number there.").toMatchObject({ visible: true });
    await statusOf("$30.00 ready").toMatchObject({ visible: true });
    expect(await site.read(named("button", "Continue to Stripe"))).toMatchObject({ visible: false });
    expect(await site.sql("SELECT github_id, set_by FROM card_payees")).toEqual([{ github_id: ada.id, set_by: mona.id }]);
    expect(await site.sql("SELECT terms_version FROM card_earnings")).toEqual([{ terms_version: maintainerTerms.version }]);
    await accessible();
    await picture("setup-payee");
    await phone("setup-payee");
    await site.sql("UPDATE card_payee_admins SET still_admin = 0");
    await site.open(setupPath);
    await statusOf(`Someone who has it can confirm ${ada.login} on this page.`).toMatchObject({ visible: true });
    await accessible();
    await picture("setup-payee-confirm");
    await phone("setup-payee-confirm");
    await tabTo(`Confirm ${ada.login}`);
    await site.press("Enter");
    await shown({ text: `${ada.login} is confirmed.` }).toMatchObject({ visible: true });
    expect(await site.sql("SELECT still_admin FROM card_payee_admins")).toEqual([{ still_admin: 1 }]);
    await site.click(named("button", `Stop paying ${ada.login}`));
    await statusOf("Nobody is named yet.").toMatchObject({ visible: true });
    expect(await site.sql("SELECT github_id FROM card_payees")).toEqual([]);
  });

  // spec/slopbot/cardPages.md, "A named payee opens setup without write access, and sees only their own step"
  it("lets a payee without write access add bank details, and shows nothing else", async () => {
    await site.cards("paying");
    await gate();
    await facts(400, 3);
    await optedIn();
    await ask(1, eve);
    await site.sql("INSERT INTO card_payees (repository_id, mode, owner_id, github_id, login, set_by, set_at) VALUES (?, 'live', ?, ?, ?, ?, ?)", repositoryId, mona.id, ada.id, ada.login, mona.id, from(-day));
    await site.sql("INSERT INTO card_payouts (payout_id, repository_id, mode, month, state, fresh_minor, taken_off_minor, amount_minor, payee_id, account_ref, method_ref, payment_ref, from_account, written_at, tried_at, posted_at) VALUES ('cpo_1', ?, 'live', '2026-11', 'posted', 4200, 0, 4200, ?, 'acct_0', 'pm_0', 'poi_0', 'fa_1', ?, ?, ?)", repositoryId, ada.id, from(-20 * day), from(-20 * day), from(-19 * day));
    await paidThisYear(ada.id, 2_000_000_000);
    await site.permission(repository, ada.login, "read");
    await signIn(ada.login, setupPath);
    await shown(named("heading", `You are named to be paid for ${repository}`)).toMatchObject({ visible: true });
    await shown({ text: "$42.00 paid out" }).toMatchObject({ visible: true });
    await shown({ text: "The November 2026 payout of $42.00 was sent to the bank." }).toMatchObject({ visible: true });
    await shown({ text: taxForm }).toMatchObject({ visible: true });
    for (const hidden of [named("button", "Turn off"), named("button", "Remove", { exact: false }), named("textbox", "GitHub login", { exact: false }), { text: eve.login }]) expect(await site.read(hidden)).toMatchObject({ visible: false });
    await accessible();
    await picture("setup-payee-only");
    await phone("setup-payee-only");
    await site.select(named("combobox", "Country you are paid in"), "United Kingdom");
    await site.click(named("radio", "A company"));
    await site.fill(named("textbox", "Email for Stripe"), "ada@payees.example");
    await tabTo("Continue to Stripe");
    await site.press("Enter");
    await expect.poll(() => site.where(), { timeout: 30_000 }).toMatch(/^https:\/\/accounts\.stripe\.com\//u);
    expect(await site.sql("SELECT github_id, country, entity, state FROM card_payee_accounts")).toEqual([{ github_id: ada.id, country: "GB", entity: "company", state: "missing" }]);
  });

  // spec/cards/payouts.md, "A payee's name is compared with the US Treasury's list, and a possible match waits for an administrator"
  it("lets an owner decide about a payee's name with a reason and change it later", async () => {
    const owner = { id: 18633264, login: "octo-owner" } as const;
    await site.cards("paying");
    await site.deploy({ ADMIN_GITHUB_IDS: String(owner.id), PROJECT_MODERATOR_GITHUB_IDS: "", OPERATOR_GITHUB_IDS: "" });
    await site.user(owner.id, owner.login);
    await gate();
    await facts(400, 3);
    await optedIn();
    await site.sql("INSERT INTO card_payees (repository_id, mode, owner_id, github_id, login, set_by, set_at) VALUES (?, 'live', ?, ?, ?, ?, ?)", repositoryId, mona.id, ada.id, ada.login, mona.id, from(-day));
    await site.sql("INSERT INTO card_payee_accounts (github_id, mode, account_ref, method_ref, country, entity, name, state, name_check, name_undecided, name_checked_at, changed_at, opened_at, looked_at) VALUES (?, 'live', 'acct_0', 'pm_0', 'US', 'person', 'Иван Петров', 'ready', 'held', 1, ?, ?, ?, ?)", ada.id, from(-hour), from(-9 * day), from(-9 * day), from(0));
    await signIn(owner.login, "/admin?section=holds");
    await shown({ text: "Иван Петров", exact: true }).toMatchObject({ visible: true });
    await accessible();
    await picture("admin-payee-names");
    await phone("admin-payee-names");
    await site.fill(named("textbox", "Reason for the decision"), "Looks like the one on the list.");
    await site.click(named("button", "The one on the list"));
    await shown({ text: "An owner marked this person as the one on the list." }).toMatchObject({ visible: true });
    expect(await site.read(named("button", "The one on the list"))).toMatchObject({ visible: false });
    await accessible();
    await picture("admin-payee-names-marked");
    await site.fill(named("textbox", "Reason for the decision"), "Compared by hand with the Treasury's list.");
    await site.click(named("button", "Another person"));
    await shown({ text: "No names wait", exact: true }).toMatchObject({ visible: true });
    expect(await site.sql("SELECT entry_id, decision, reason, decided_by FROM card_name_decisions ORDER BY decision_id")).toEqual([{ entry_id: "whole-name", decision: "listed", reason: "Looks like the one on the list.", decided_by: owner.id }, { entry_id: "whole-name", decision: "another-person", reason: "Compared by hand with the Treasury's list.", decided_by: owner.id }]);
  });

  // spec/cards/payouts.md, "Payouts have their own switch, and recording sends nothing"
  it("says payouts have not started while the switch only records", async () => {
    await site.cards("recording");
    await gate();
    await facts(400, 3);
    await optedIn();
    await signIn(mona.login, setupPath);
    await statusOf("Payouts have not started yet. Until they do, we record your project's shares.").toMatchObject({ visible: true });
    await statusOf("Nobody is named yet.").toMatchObject({ visible: true });
    await accessible();
    await picture("setup-payouts-recording");
  });

  // spec/frontend/feePages.md, "The setup page says which payouts have not started"
  it("names the payouts that have not started when only the other kind has, and tells a held person whom to write to", async () => {
    const readPath = "/api/v1/slopbot-cards/repositories";
    const payouts = { started: false, detailsOpen: false, payee: { login: mona.login, isYou: true, details: "ready", settlesAt: null, taxForm: "not-needed" }, readyMinor: 0, onItsWayMinor: 0, paidMinor: 0, last: null, waitsFor: null as string | null };
    const deposits = { offered: true, wallet: "0x067672F421262f086e25b1789eaE05D9886D132d", monthMinor: 0, totalMinor: 375, waiting: false, payoutsStarted: true, onHold: false, payments: [{ network: "base-mainnet", amountMinor: 375, slopMicro: null, sentAt: "2027-02-01T00:15:00.000Z", transaction: `0x${"cd".repeat(32)}` }] };
    const view = (cards: Partial<typeof payouts>, coins: Partial<typeof deposits>) => ({ on: true, repository, repositoryId, enabled: true, enabledSince: from(-day), testMode: false, told: true, trusted: [], pulls: [], earning: { status: "earns", waitingMinor: 0, readyMinor: 0, monthMinor: 0, pausedUntil: null }, payouts: { ...payouts, ...cards }, deposits: { ...deposits, ...coins } });
    const inCoins = (text: string) => ({ text, within: named("region", "Project wallet for deposits") });
    const hold = "Your payout is on hold. Email hello@slop.cash.";
    await signIn(mona.login, "/");
    await site.serve(readPath, 200, view({}, {}));
    await site.open(setupPath);
    await statusOf("Payouts for cards have not started yet. Until they do, we record your project's shares.").toMatchObject({ visible: true });
    await shown(inCoins("A part is paid in the month after its deposit was kept.")).toMatchObject({ visible: true });
    expect(await site.read({ text: "Payouts have not started yet." })).toMatchObject({ visible: false });
    expect(await site.read({ text: hold })).toMatchObject({ visible: false });
    await accessible();
    await picture("setup-only-deposits-started");
    await site.serve(readPath, 200, view({ started: true, detailsOpen: true, waitsFor: "hold" }, { payoutsStarted: false, onHold: true, payments: [] }));
    await site.open(setupPath);
    await shown(inCoins("Payouts for deposits have not started yet.")).toMatchObject({ visible: true });
    await shown(inCoins(hold)).toMatchObject({ visible: true });
    await statusOf(hold).toMatchObject({ visible: true });
    expect(await site.read({ text: "Payouts have not started yet." })).toMatchObject({ visible: false });
    await accessible();
    await picture("setup-on-hold");
    await phone("setup-on-hold");
    await site.serve(readPath, 200, view({ started: true, detailsOpen: true, waitsFor: "check" }, { onHold: false }));
    await site.open(setupPath);
    await statusOf("We are still checking the next payout. There is nothing you need to do.").toMatchObject({ visible: true });
    expect(await site.read({ text: hold })).toMatchObject({ visible: false });
  });

  // spec/slopbot/cardDeposits.md, "A project can ask for cards only"
  it("lets a project choose cards only before it turns the gate on, and offer the deposit again later", async () => {
    await site.cards("live");
    await signIn(mona.login, setupPath);
    const choice = named("checkbox", "Also offer a stablecoin deposit");
    const stored = () => site.sql("SELECT enabled, deposits_off FROM card_repositories");
    const bullet = { text: "deposit in USDC or USDG instead. It goes back if you merge or use the work" };
    await shown(choice).toMatchObject({ visible: true });
    await shown(bullet).toMatchObject({ visible: true });
    await site.click(choice);
    await shown(bullet).toMatchObject({ visible: false });
    expect(await stored()).toEqual([]);
    await accessible();
    await picture("setup-cards-only-off");
    await site.click(named("button", "Turn on"));
    await shown({ text: "Turned on for new pull requests." }).toMatchObject({ visible: true });
    expect(await stored()).toEqual([{ enabled: 1, deposits_off: 1 }]);
    await shown(bullet).toMatchObject({ visible: false });
    await picture("setup-cards-only-on");
    await phone("setup-cards-only-on");
    await site.click(choice);
    await shown({ text: "New contributors can pay a deposit instead." }).toMatchObject({ visible: true });
    expect(await stored()).toEqual([{ enabled: 1, deposits_off: 0 }]);
    await site.click(choice);
    await shown({ text: "Cards only. New requests don't offer a deposit." }).toMatchObject({ visible: true });
    expect(await stored()).toEqual([{ enabled: 1, deposits_off: 1 }]);
  });

  // spec/frontend/feePages.md, "The card gate's deposit is exactly US$5 in a chain's stablecoin, or the SLOP its ask fixed, kept to the address its ask fixed"; spec/fees/projectPayments.md, "A project sees what it was paid and when, once a payment is paid"
  it("sets, changes and clears the project's wallet, says why an address is refused, and shows each deposit", async () => {
    const readPath = "/api/v1/slopbot-cards/repositories";
    const walletPath = `${readPath}/wallet`;
    const wallet = "0x067672F421262f086e25b1789eaE05D9886D132d";
    const pull = (number: number, shown: string, deposit?: string) => ({ number, login: ada.login, askedAt: from(-day), amountMinor: 500, chargesAfter: shown === "InNotice" ? from(5 * day) : null, shown, mayWaive: deposit === "held", ...(deposit === undefined ? {} : { deposit }) });
    const view = (deposits?: { offered: boolean; wallet: string | null; monthMinor: number; totalMinor: number; waiting: boolean; payoutsStarted: boolean; onHold: boolean; payments: ReadonlyArray<{ network: string; amountMinor: number; sentAt: string; transaction: string }> }, status = "earns", depositsOff = false) => ({
      on: true, repository, repositoryId, enabled: true, enabledSince: from(-day), testMode: false, told: true, trusted: [],
      pulls: [pull(61, "WaitingForDecision", "held"), pull(62, "InNotice", "held"), pull(63, "OwesNothing", "sent-back"), pull(64, "ChargeNoted", "kept"), pull(65, "WaitingForCard")],
      ...(depositsOff ? { depositsOff: true } : {}),
      earning: { status, waitingMinor: 0, readyMinor: 0, monthMinor: 0, pausedUntil: null },
      ...(deposits === undefined ? {} : { deposits }),
    });
    const none = { offered: true, wallet: null, monthMinor: 0, totalMinor: 0, waiting: false, payoutsStarted: false, onHold: false, payments: [] };
    const section = named("region", "Project wallet for deposits");
    const says = (text: string) => shown({ text, within: section }).toMatchObject({ visible: true });
    await signIn(mona.login, "/");
    for (const closed of [view(), view({ ...none, offered: false }), view(none, "not-opted-in"), view(none, "earns", true)]) {
      await site.serve(readPath, 200, closed);
      await site.open(setupPath);
      await shown(named("heading", "Recent pull requests")).toMatchObject({ visible: true });
      expect(await site.read(section)).toMatchObject({ visible: false });
    }

    await site.serve(readPath, 200, view(none));
    await site.open(setupPath);
    await says("No wallet is set, so a kept deposit goes to Slop Cash and your project gets nothing.");
    await says("Slop Cash keeps it and plans to pay your project US$3.75 of it, each month, from its own money to this wallet. Payouts have not started yet.");
    await says("Copy it from your wallet, with its capital letters. This one address receives on both chains, so it must accept USDC on Base and USDG on Robinhood Chain.");
    for (const text of ["Deposit held, waiting for you", "Closed, deposit held, to be kept after", "Deposit sent back", "Deposit kept", "Waiting for a card"]) await shown({ text }).toMatchObject({ visible: true });
    await accessible();
    await picture("setup-wallet-none");

    await site.serve(readPath, 200, view({ ...none, wallet }, "not-opted-in"));
    await site.open(setupPath);
    await says("The share is not on, so new requests give your project nothing and don't use this wallet.");
    expect(await site.read({ text: "US$3.75", within: section })).toMatchObject({ visible: false });
    await site.serve(readPath, 200, view(none));
    await site.open(setupPath);

    const field = named("textbox", "Wallet address", { within: section });
    await site.allow("400");
    await site.serve(walletPath, 400, { error: "invalid_address", message: "That address is mistyped. Copy it from your wallet with its capital letters." });
    await site.fill(field, wallet.toLowerCase());
    await tabTo("Save wallet");
    await site.press("Enter");
    await says("That address is mistyped. Copy it from your wallet with its capital letters.");
    await shown({ role: "alert", within: section }).toMatchObject({ visible: true });
    await shown(field).toMatchObject({ value: wallet.toLowerCase() });
    await accessible();
    const barred = "US sanctions law stops us from paying that address. Use another wallet.";
    await site.serve(walletPath, 400, { error: "address_barred", message: barred });
    await site.click(named("button", "Save wallet"));
    await says(barred);

    await site.serve(walletPath, 200, view({ ...none, wallet, monthMinor: 375, totalMinor: 1125 }));
    await site.fill(field, ` ${wallet} `);
    await site.click(named("button", "Save wallet"));
    await says("The wallet is saved. It applies to new requests only.");
    await says(wallet);
    await says("$3.75 this month");
    await says("$11.25 in total");
    await shown(named("button", "Change wallet")).toMatchObject({ visible: true });
    await accessible();
    await picture("setup-wallet-set");
    await phone("setup-wallet-set");

    await site.serve(walletPath, 200, view({ ...none, monthMinor: 375, totalMinor: 1125 }));
    await site.click(named("button", "Clear wallet"));
    await says("The wallet is cleared. New requests give your project nothing.");
    expect((await site.sent()).filter((entry) => entry.path === walletPath).map((entry) => entry.method)).toEqual(["PUT", "PUT", "PUT", "PUT"]);

    await site.serve(readPath, 200, view({ ...none, waiting: true }, "earns", true));
    await site.open(setupPath);
    await says("Payouts have not started yet.");
    expect(await site.read({ text: "Paid to your project", within: section })).toMatchObject({ visible: false });

    const payments = [{ network: "robinhood-mainnet", amountMinor: 375, slopMicro: null, sentAt: "2027-02-01T00:15:00.000Z", transaction: `0x${"ab".repeat(32)}` }, { network: "base-mainnet", amountMinor: 1125, slopMicro: null, sentAt: "2027-02-01T00:15:00.000Z", transaction: `0x${"cd".repeat(32)}` }, { network: "robinhood-mainnet", amountMinor: 188, slopMicro: 150_000_000, sentAt: "2027-02-01T00:15:00.000Z", transaction: `0x${"ef".repeat(32)}` }];
    await site.serve(readPath, 200, view({ ...none, wallet, totalMinor: 1500, payoutsStarted: true, payments }));
    await site.open(setupPath);
    await says("A part is paid in the month after its deposit was kept.");
    await says("$3.75 in USDG on Robinhood Chain");
    await says("$11.25 in USDC on Base");
    await says("150 SLOP on Robinhood Chain");
    await says("Sent Feb 1, 2027, 12:15 AM UTC");
    expect(await site.read({ text: "Payouts have not started yet.", within: section })).toMatchObject({ visible: false });
    await shown(named("link", "Transaction for $11.25 sent Feb 1, 2027, 12:15 AM UTC", { within: section })).toMatchObject({ href: `https://basescan.org/tx/0x${"cd".repeat(32)}` });
    await accessible();
    await picture("setup-wallet-paid");
    await phone("setup-wallet-paid");
  });

  // spec/slopbot/cardPages.md, "Setup shows whether a repository earns, and its admin turns the share on"
  it("says that only an admin can turn the share on, and stores nothing", async () => {
    await site.cards("live");
    await gate();
    await facts(400, 3);
    await site.permission(repository, eve.login, "write");
    await site.allow("403");
    await signIn(eve.login, setupPath);
    await site.click(named("checkbox", "I accept the maintainer terms", { exact: false }));
    await site.click(named("button", "Start earning"));
    await shown({ text: "Only someone with admin access to the repository can turn the share on." }).toMatchObject({ visible: true });
    expect(await site.sql("SELECT opted_in_by FROM card_earnings")).toEqual([{ opted_in_by: null }]);
  });

  // spec/cards/shares.md, "A repository earns at 183 days with merged work from three outside people"
  it.each([["young", 20, 3], ["quiet", 400, 1]] as const)("tells a %s repository why it cannot earn yet, and offers no switch", async (_, age, people) => {
    await site.cards("live");
    await gate();
    await facts(age, people);
    await signIn(mona.login, setupPath);
    await statusOf("This repository can't earn yet. It needs to be at least 6 months old, with merged work from 3 outside people. Slopbot still works here for free.").toMatchObject({ visible: true });
    expect(await site.read(named("button", "Start earning"))).toMatchObject({ visible: false });
    await accessible();
  });

  // spec/cards/shares.md, "A charge shares nothing when its price is old, nobody was told, the card is linked, disputes pause it, the month is full or nothing is left"
  it("says that two disputed charges pause new shares, and until when", async () => {
    await site.cards("live");
    await gate();
    await facts(400, 3);
    await site.sql("UPDATE card_earnings SET opted_in_by = ?, opted_in_at = ?, terms_version = ?", mona.id, from(-20 * day), maintainerTerms.version);
    for (const number of [51, 52]) {
      await ask(number, ada, "settled");
      await charge(number, ada, "disputed");
    }
    await signIn(mona.login, setupPath);
    await statusOf("New shares are paused after two disputed charges. Email hello@slop.cash.").toMatchObject({ visible: true });
    await statusOf("The pause ends by itself on").toMatchObject({ visible: true });
    await accessible();
    await picture("setup-paused");
  });
});

describe("Switch private reports", () => {
  const reportsOf = (text: string) => shown({ text, within: named("region", "Private security reports") });
  const pagePath = `/report/${repository}`;

  // spec/backend/privateReportSetup.md, "The first switch opens one record, and every later one only adds a line"; spec/backend/privateReportSetup.md, "The report page opens only while a report could be sent"; spec/security/privateReports.md, "Story: Take private reports for a repository without listing it"
  it("opens and closes a report page for an unlisted repository", async () => {
    await site.allow("404");
    await site.open(pagePath);
    await shown({ text: "This repository is not taking private reports on Slop Cash." }).toMatchObject({ visible: true });
    await accessible();

    await signIn(mona.login, setupPath);
    await reportsOf("Off. This repository takes no new private reports here.").toMatchObject({ visible: true });
    await tabTo("Turn on reports");
    await site.press("Enter");
    await reportsOf("Private reports are on.").toMatchObject({ visible: true });
    await shown(named("link", `slop.cash${pagePath}`)).toMatchObject({ visible: true, href: pagePath });
    await accessible();
    await picture("setup-reports-on");
    await phone("setup-reports-on");
    expect(await site.sql("SELECT status, json_extract(manifest, '$.listingTier') AS tier FROM projects")).toEqual([{ status: "paused", tier: "unlisted" }]);

    await signOut(mona.login);
    await signIn(ada.login, pagePath);
    await shown({ text: "There is no reward for a report here." }).toMatchObject({ visible: true });
    await site.fill(named("textbox", "Summary"), "Token printed in the debug log");
    await site.fill(named("textbox", "Description"), "Run the attached script against main: the debug log prints the session token.");
    await accessible();
    await picture("report-page");
    await phone("report-page");
    await site.click(named("button", "Review report"));
    await site.click(named("button", "Submit private report"));
    await shown(named("heading", "Report received")).toMatchObject({ visible: true });
    expect(await site.sql("SELECT reporter_github_id AS reporter, advisory_repository AS repository FROM security_cases")).toEqual([{ reporter: String(ada.id), repository }]);

    await signOut(ada.login);
    await signIn(mona.login, setupPath);
    await site.click(named("button", "Turn off reports"));
    await reportsOf("Private reports are off.").toMatchObject({ visible: true });
    await site.open(pagePath);
    await shown({ text: "This repository is not taking private reports on Slop Cash." }).toMatchObject({ visible: true });
  });

  // spec/slopbot/cardPages.md, "Setup opens on what the maintainer came for, and ends with what they can fund"
  it("opens on private reports for a maintainer who came for them, with nothing switched on", async () => {
    await site.open("/secure-your-repo");
    await site.fill(named("textbox", "Your GitHub repo"), repository);
    await site.click(named("button", "Turn on private reports"));
    await at(`/slopbot/setup?for=reports&repo=${encodeURIComponent(repository)}`);
    await shown({ text: "Sign in with GitHub to set up a repository." }).toMatchObject({ visible: true });

    const top = async (title: string) => (await site.box(named("heading", title, { level: 2 })))?.top ?? Number.NaN;
    const [reports, cards, funding] = ["Private security reports", "Ask new contributors for a card", "Want more people? Put up money"] as const;
    await site.cards("live");
    await signIn(mona.login, `${setupPath}&for=reports`);
    await reportsOf("Off. This repository takes no new private reports here.").toMatchObject({ visible: true });
    await shown({ text: `Slopbot is on ${repository}.` }).toMatchObject({ visible: true });
    expect(await site.read(named("link", "Install Slopbot on GitHub"))).toMatchObject({ visible: false });
    await shown(named("button", "See card setup")).toMatchObject({ visible: true });
    expect(await site.read({ text: "Off. Nobody is asked for a card on this repository." })).toMatchObject({ visible: false });
    expect(await site.read(named("heading", "People you trust", { level: 2 }))).toMatchObject({ visible: false });
    expect(await top(reports)).toBeLessThan(await top(cards));
    expect(await top(cards)).toBeLessThan(await top(funding));
    await shown(named("link", "Monthly pool")).toMatchObject({ visible: true, href: `/projects/new?repo=${encodeURIComponent(repository)}` });
    await accessible();
    await picture("setup-for-reports");
    await phone("setup-for-reports");
    await tabTo("See card setup");
    await site.press("Enter");
    await shown({ text: "Off. Nobody is asked for a card on this repository." }).toMatchObject({ visible: true });
    await shown(named("heading", "People you trust", { level: 2 })).toMatchObject({ visible: true });
    expect(await site.read(named("button", "See card setup"))).toMatchObject({ visible: false });
    await tabTo("Turn on");
    await accessible();

    await site.open(setupPath);
    await shown({ text: "Off. Nobody is asked for a card on this repository." }).toMatchObject({ visible: true });
    await reportsOf("Off. This repository takes no new private reports here.").toMatchObject({ visible: true });
    expect(await top(cards)).toBeLessThan(await top(reports));
    expect(await site.sql("SELECT id FROM projects")).toEqual([]);
  });

  // spec/slopbot/cardPages.md, "Setup asks for Slopbot only where it is missing"
  it("asks for the install when Slopbot is missing from the opened repository", async () => {
    await site.sql("DELETE FROM slopbot_installations");
    await site.installation({ id: 81, account: mona.login, repositories: [] });
    await signIn(mona.login, `${setupPath}&for=reports`);
    await shown({ text: `Slopbot has to be on ${repository} first.` }).toMatchObject({ visible: true });
    await shown(named("link", "Install Slopbot on GitHub")).toMatchObject({ visible: true });
    expect(await site.read({ text: `Slopbot is on ${repository}.` })).toMatchObject({ visible: false });
    expect(await site.read(named("button", "Turn on reports"))).toMatchObject({ visible: false });
    await accessible();
    await picture("setup-slopbot-missing");
  });

  // spec/security/privateReports.md, "Only a current administrator turns it on, on a public repository that has Slopbot"
  it("offers no switch to a member who only writes", async () => {
    await site.permission(repository, eve.login, "write");
    await signIn(eve.login, setupPath);
    await reportsOf("Only an administrator of this repository can turn on private reports.").toMatchObject({ visible: true });
    await shown({ text: `Slopbot is on ${repository}.` }).toMatchObject({ visible: true });
    expect(await site.read(named("button", "Turn on reports"))).toMatchObject({ visible: false });
    expect(await site.sql("SELECT id FROM projects")).toEqual([]);
  });
});
