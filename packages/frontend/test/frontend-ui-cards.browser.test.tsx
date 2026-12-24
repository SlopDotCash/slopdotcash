// spec/slopbot/cardPages.md, "Story: Save a card, see what it paid, and run the gate from the site"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { accessible, at, named, shown, signIn, site, tabTo } from "./support/ui/browser.ts";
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

const ask = (number: number, author: { readonly id: number; readonly login: string }, state: "asked" | "carded" | "closed" | "settled" = "asked", closeIn = 20 * hour) =>
  site.sql("INSERT INTO card_asks (repository_id, pull_number, author_id, author_login, asked_at, close_at, comment_id, state, mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'live')", repositoryId, number, author.id, author.login, from(-4 * day), from(closeIn), 9000 + number, state);

const holder = (person: { readonly id: number }, state: "active" | "failed" | "blocked" | "removed") =>
  site.sql("INSERT INTO card_holders (github_id, customer_ref, method_ref, fingerprint, test_mode, terms_version, agreed_at, state) VALUES (?, ?, ?, ?, 0, '2026-12-23', ?, ?)", person.id, `cus_${String(person.id)}`, `pm_${String(person.id)}`, `fp_${String(person.id)}`, from(-5 * day), state);

const notice = (number: number, author: { readonly id: number }, outcome: "confirmed" | "waived" = "confirmed") =>
  site.sql("INSERT INTO card_rejections (repository_id, pull_number, author_id, closed_by_id, closed_at, due_at, confirmed_at, outcome) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", repositoryId, number, author.id, mona.id, from(-day), from(2 * day), from(-day), outcome);

const charge = (number: number, author: { readonly id: number }, state: "paid" | "failed" | "refunded" | "disputed", ago = day) =>
  site.sql("INSERT INTO card_charges (repository_id, pull_number, github_id, amount_minor, mode, payment_ref, state, created_at, updated_at) VALUES (?, ?, ?, 200, 'live', ?, ?, ?, ?)", repositoryId, number, author.id, `pi_${String(number)}`, state, from(-ago), from(-ago));

beforeEach(async () => {
  await site.start();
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
    await shown({ text: "If a maintainer closes it without using it, you pay $2." }).toMatchObject({ visible: true });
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
    expect(await site.sql("SELECT github_id, state, terms_version FROM card_holders")).toEqual([{ github_id: ada.id, state: "active", terms_version: "2026-12-23" }]);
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
      "Terms version 2026-12-23",
      "Rowoon Inc. provides the card service for Slopbot under license from Slop Cash.",
      "If a maintainer rejects it, you pay $2 once, after at least 3 days' notice.",
      "Card income is not part of the SLOP buyback.",
      "Ask within 60 days and you get it back in full",
      "Your card statement should say SLOP CASH* SLOPBOT.",
      "You have no saved card when the notice ends.",
      "Slopbot asks for a card again on your open pull requests that need one, and you have a new 24 hours.",
      "until every such rejection is withdrawn",
      "If your bank only wants you to approve the payment",
      "If your bank only asks us about a charge, we refund it right away",
    ]) await shown({ text }).toMatchObject({ visible: true });
    await accessible();
    await picture("terms");
    await phone("terms");
    await site.click(named("link", "privacy policy", { exact: true }));
    await at("/privacy");
    await shown(named("heading", "Card service: what we store, and why")).toMatchObject({ visible: true });
    await shown({ text: "We never see or store your card number" }).toMatchObject({ visible: true });
    await accessible();
    await picture("privacy");
    await phone("privacy");
  });
});

describe("See and remove a saved card in Settings", () => {
  // spec/slopbot/cardPages.md, "Settings shows the saved card, its charges and one refund, and warns before a removal that would lock the person out"
  it("lists the notice and the charge, refunds once, and warns before a removal that locks the person out", async () => {
    await site.cards("live");
    await gate();
    await ask(4, ada, "settled");
    await charge(4, ada, "paid", 3 * day);
    await ask(5, ada, "carded");
    await notice(5, ada);
    await holder(ada, "active");
    await signIn(ada.login, "/account");
    const section = named("region", "Card for Slopbot");
    await shown(named("heading", "Card for Slopbot")).toMatchObject({ visible: true });
    await shown({ text: "A card is saved with Stripe since" }).toMatchObject({ visible: true });
    await shown(named("link", `${repository}#4`)).toMatchObject({ visible: true });
    await shown(named("link", `${repository}#5`)).toMatchObject({ visible: true });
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

  // spec/slopbot/cardPages.md, "Every setup action needs write access now, and a waive counts before Slopbot has said so on GitHub"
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
    await picture("setup-off");
    await tabTo("Turn on");
    await site.press("Enter");
    await shown({ text: "Turned on for new pull requests." }).toMatchObject({ visible: true });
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
    await site.open(setupPath);
    await shown({ text: "Closed, $2 to be charged after" }).toMatchObject({ visible: true });
    await shown({ text: "A job that uses a person's own token looks like that person rejecting the work." }).toMatchObject({ visible: true });
    await accessible();
    await picture("setup-on");
    await phone("setup-on");
    await site.click(named("button", "Waive #5"));
    await shown({ text: "Waived #5." }).toMatchObject({ visible: true });
    await shown({ text: "Slopbot could not update the pull request on GitHub yet." }).toMatchObject({ visible: true });
    expect(await site.sql("SELECT outcome FROM card_rejections")).toEqual([{ outcome: "waived" }]);
    expect(await site.read(named("button", "Waive #5"))).toMatchObject({ visible: false });
    await picture("setup-waived");

    await site.click(named("button", `Remove ${eve.login}`));
    await shown({ text: `${eve.login} is no longer trusted here.` }).toMatchObject({ visible: true });
    await site.click(named("button", "Turn off"));
    await shown({ text: "Turned off. Nothing more is asked or charged here." }).toMatchObject({ visible: true });
    expect(await site.sql("SELECT enabled FROM card_repositories")).toEqual([{ enabled: 0 }]);
  });
});
