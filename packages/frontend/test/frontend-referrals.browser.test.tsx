import { Effect, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { referralMessages } from "../src/flows/account/referral.vibe";
import { ReferralSection, ReferralShare } from "../src/referrals/index.ts";
import { RequestedReposPage } from "../src/screens/requested/index.ts";
import { BrowserSession } from "../src/session/browserSession.vibe";

interface Account {
  readonly githubId: string;
  readonly login: string;
  code: string | null;
}

interface Posted {
  readonly code: unknown;
  readonly contentType: string | null;
  readonly actor: string | null;
}

interface Flag {
  readonly repo: string;
  readonly expiresAt: string;
  readonly listedAs: string | null;
}

interface FlagPost {
  readonly repo: unknown;
  readonly action: unknown;
}

const settingsRoute: Route = { kind: "Account", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };
const requestedRoute: Route = { ...settingsRoute, kind: "Requested" };
const testAddress = location.href;
const flagExpiry = "2027-02-20T12:00:00.000Z";
const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previousActEnvironment = environment.IS_REACT_ACT_ENVIRONMENT;
const opened: Array<{ root: Root; runtime: PageRuntime }> = [];

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function fakeBackend(accounts: ReadonlyArray<Account>, counts = new Map<string, number>()) {
  let current = accounts[0];
  let held: Promise<void> | undefined;
  let release: () => void = () => undefined;
  const posted: Posted[] = [];
  const mine: Flag[] = [];
  const flagged: FlagPost[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    if (path === "/api/v1/project-session") return json(200, { session: current === undefined ? null : { githubId: current.githubId, githubLogin: current.login, admin: false } });
    if (path === "/api/v1/points/me") {
      if (current === undefined) return json(401, { error: "unauthorized", message: "Sign in with GitHub" });
      return json(200, { actor: { id: `U_${current.login}`, login: current.login }, joinedAt: "2026-10-01T00:00:00Z", public: true, welcome: 5, socialPoints: 0, referralCode: current.code });
    }
    if (path === "/api/v1/referrals/code" && request.method === "POST") {
      const owner = current;
      const body = (await request.json()) as { code: unknown };
      const actor = request.headers.get("x-slop-expected-github-id");
      posted.push({ code: body.code, contentType: request.headers.get("content-type"), actor });
      const waiting = held;
      held = undefined;
      if (waiting !== undefined) await waiting;
      if (owner === undefined || actor !== owner.githubId) return json(403, { error: "actor_changed", message: "The signed-in account changed. Reload and try again." });
      if (body.code === "team-test") return json(403, { error: "team_account", message: "Team accounts cannot have a referral link." });
      if (body.code === "taken-name") return json(409, { error: "code_taken", message: "That name is taken. Choose another." });
      owner.code = String(body.code);
      return json(200, { code: owner.code });
    }
    if (path === "/api/v1/repo-requests" && request.method === "GET") {
      const repos = [...counts].filter(([, count]) => count > 0).map(([repo, count]) => ({ repo, count, newestAt: "2026-11-22T12:00:00.000Z" }));
      return json(200, { repos, mine: current === undefined ? null : [...mine] });
    }
    if (path === "/api/v1/repo-requests" && request.method === "POST") {
      const body = (await request.json()) as { repo: string; action: string };
      flagged.push({ repo: body.repo, action: body.action });
      if (body.repo === "acme/self") return json(409, { error: "own_repo", message: "You cannot flag your own repository." });
      const before = counts.get(body.repo) ?? 0;
      if (body.action === "withdraw") {
        mine.splice(mine.findIndex((flag) => flag.repo === body.repo), 1);
        counts.set(body.repo, before - 1);
        return json(200, { repo: body.repo, count: before - 1, flagged: false, expiresAt: null });
      }
      if (!mine.some((flag) => flag.repo === body.repo)) {
        mine.push({ repo: body.repo, expiresAt: flagExpiry, listedAs: null });
        counts.set(body.repo, before + 1);
      }
      return json(200, { repo: body.repo, count: counts.get(body.repo), flagged: true, expiresAt: flagExpiry });
    }
    return json(404, { error: "not_found", message: `No fake for ${request.method} ${path}` });
  };
  return {
    fetch,
    posted,
    flagged,
    signInAs: (account: Account) => {
      current = account;
    },
    holdNextSave: () => {
      held = new Promise<void>((resolve) => {
        release = resolve;
      });
    },
    releaseSave: () => release(),
  };
}

type Backend = ReturnType<typeof fakeBackend>;

async function openSettings(backend: Backend, Section = ReferralSection) {
  const runtime: PageRuntime = ManagedRuntime.make(Layer.provideMerge(pageServices(settingsRoute), Layer.succeed(FetchHttpClient.Fetch, backend.fetch)));
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  opened.push({ root, runtime });
  await act(() => Promise.resolve(root.render(<Section runtime={runtime} />)));
  return runtime;
}

async function openRequested(backend: Backend, search: string) {
  history.replaceState(null, "", `${location.pathname}${search}`);
  const runtime: PageRuntime = ManagedRuntime.make(Layer.provideMerge(pageServices(requestedRoute), Layer.succeed(FetchHttpClient.Fetch, backend.fetch)));
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  opened.push({ root, runtime });
  await act(() => Promise.resolve(root.render(<RequestedReposPage runtime={runtime} route={requestedRoute} />)));
}

async function visit(search: string) {
  await act(() =>
    Promise.resolve().then(() => {
      history.replaceState(null, "", `${location.pathname}${search}`);
      dispatchEvent(new PopStateEvent("popstate"));
    }),
  );
}

async function closeAll() {
  for (const { root, runtime } of opened.splice(0)) {
    await act(() => Promise.resolve(root.unmount()));
    await runtime.dispose();
  }
  document.body.replaceChildren();
  history.replaceState(null, "", testAddress);
  vi.restoreAllMocks();
}

function recordClipboard() {
  const copied: string[] = [];
  vi.spyOn(navigator.clipboard, "writeText").mockImplementation((text) => {
    copied.push(text);
    return Promise.resolve();
  });
  return copied;
}

const section = () => page.getByRole("region", { name: "Referral links", exact: true });
const nameBox = () => section().getByRole("textbox", { name: "Link name", exact: true });
const saveButton = () => section().getByRole("button", { name: "Save", exact: true });
const shownLinks = () => [...document.querySelectorAll<HTMLElement>('#referral [role="group"]')].map((node) => node.textContent);
const link = () => shownLinks().at(-1) ?? null;
const alertText = () => document.querySelector<HTMLElement>('#referral [role="alert"]')?.textContent ?? null;
const flagRegion = () => page.getByRole("region", { name: "Flag a repo", exact: true });
const yourFlags = () => page.getByRole("region", { name: "Your flags", exact: true });
const boardRows = () => [...document.querySelectorAll<HTMLTableRowElement>("main table tbody tr")].map((row) => [row.querySelector("th")?.textContent ?? "", row.querySelector("td")?.textContent ?? ""]);
const doneText = () => document.querySelector<HTMLElement>('main > p[role="status"]')?.textContent ?? null;
const pageAlerts = () => [...document.querySelectorAll<HTMLElement>('main [role="alert"]')].map((node) => node.textContent);
const savedShown = () => [...document.querySelectorAll<HTMLElement>('#referral [role="status"]')].some((node) => node.textContent === "Saved.");

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(closeAll);
afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
});

// spec/frontend/referralSettings.md, "Story: Edit and save the current account's referral name"; spec/frontend/referralSettings.md, "A loaded account owns the displayed link and the editable draft"; spec/frontend/referralSettings.md, "Exactly one request can act for each active account lifetime"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
describe("Edit and save the current account's referral name", () => {
  it("a member names their referral link, sees refusals, and reads the saved link back after a reload", async () => {
    const member: Account = { githubId: "900000098", login: "lt", code: null };
    const backend = fakeBackend([member]);
    await openSettings(backend);

    await expect.element(nameBox()).toHaveValue("");
    await expect.element(saveButton()).toBeDisabled();
    expect(link()).toBeNull();

    await userEvent.fill(nameBox(), "ab");
    await userEvent.click(saveButton());
    await expect.poll(alertText).toBe(referralMessages.rule);
    expect(backend.posted).toEqual([]);

    await userEvent.fill(nameBox(), "taken-name");
    await userEvent.click(saveButton());
    await expect.poll(alertText).toBe("That name is taken. Choose another.");
    await expect.element(nameBox()).toHaveValue("taken-name");
    expect(link()).toBeNull();

    await userEvent.fill(nameBox(), "DrewBuilds");
    await userEvent.keyboard("{Enter}");
    await expect.poll(savedShown).toBe(true);
    expect({ alert: alertText(), link: link() }).toEqual({ alert: null, link: `${location.origin}/referral/DrewBuilds` });
    expect(shownLinks()).toEqual([`${location.origin}/referral/DrewBuilds/slopbot`, `${location.origin}/referral/DrewBuilds`]);
    await expect.element(saveButton()).toBeDisabled();
    expect(backend.posted).toEqual([
      { code: "taken-name", contentType: "application/json", actor: member.githubId },
      { code: "DrewBuilds", contentType: "application/json", actor: member.githubId },
    ]);

    await closeAll();
    await openSettings(backend);
    await expect.element(nameBox()).toHaveValue("DrewBuilds");
    expect(link()).toBe(`${location.origin}/referral/DrewBuilds`);
  });

  it("a refused save keeps the saved link, and a reply that lands after the account changed is dropped", async () => {
    const alice: Account = { githubId: "900000098", login: "link-test", code: "DrewBuilds" };
    const bob: Account = { githubId: "900000099", login: "other-test", code: "BobLink" };
    const backend = fakeBackend([alice, bob]);
    const runtime = await openSettings(backend);
    await expect.element(nameBox()).toHaveValue("DrewBuilds");

    await userEvent.fill(nameBox(), "taken-name");
    await userEvent.click(saveButton());
    await expect.poll(alertText).toBe("That name is taken. Choose another.");
    expect(link()).toBe(`${location.origin}/referral/DrewBuilds`);

    backend.holdNextSave();
    await userEvent.fill(nameBox(), "Bravo-2");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => backend.posted.length).toBe(2);
    await expect.element(nameBox()).toBeDisabled();

    backend.signInAs(bob);
    await runtime.runPromise(Effect.gen(function* () {
      const browser = yield* BrowserSession;
      yield* browser.observe("changed");
    }));
    await expect.element(nameBox()).toHaveValue("BobLink");
    expect(link()).toBe(`${location.origin}/referral/BobLink`);

    backend.releaseSave();
    await expect.poll(() => alice.code).toBe("Bravo-2");
    await expect.element(nameBox()).toHaveValue("BobLink");
    expect({ link: link(), saved: savedShown(), alert: alertText() }).toEqual({ link: `${location.origin}/referral/BobLink`, saved: false, alert: null });

    await userEvent.fill(nameBox(), "Bob-2");
    await userEvent.keyboard("{Enter}");
    await expect.poll(savedShown).toBe(true);
    expect({ link: link(), bob: bob.code, alice: alice.code, posted: backend.posted.map((sent) => [sent.code, sent.actor]) }).toEqual({
      link: `${location.origin}/referral/Bob-2`,
      bob: "Bob-2",
      alice: "Bravo-2",
      posted: [
        ["taken-name", alice.githubId],
        ["Bravo-2", alice.githubId],
        ["Bob-2", bob.githubId],
      ],
    });
  });
});

// spec/frontend/referralSettings.md, "A member without a name gets their GitHub login as the name"; spec/frontend/referralSettings.md, "Ready-made messages carry the Slopbot link and say who is paid"
describe("Every member has a link and something to say with it", () => {
  const shareLink = () => page.getByRole("link", { name: "Post on X", exact: true });
  const copyMessage = () => page.getByRole("button", { name: "Copy a message for a maintainer", exact: true });

  it("a member without a name gets their login once, with messages that carry the link and say who is paid", async () => {
    const member: Account = { githubId: "900000098", login: "link-test", code: null };
    const backend = fakeBackend([member]);
    const copied = recordClipboard();
    await openSettings(backend);

    const slopbotLink = `${location.origin}/referral/link-test/slopbot`;
    await expect.poll(shownLinks).toEqual([slopbotLink, `${location.origin}/referral/link-test`]);
    await expect.element(nameBox()).toHaveValue("link-test");
    expect({ saved: savedShown(), alert: alertText() }).toEqual({ saved: false, alert: null });

    const post = new URL(shareLink().element().getAttribute("href") ?? "");
    expect([post.origin + post.pathname, post.searchParams.get("url")]).toEqual(["https://x.com/intent/post", slopbotLink]);
    expect(post.searchParams.get("text")).toContain("I can earn $10");
    await userEvent.click(copyMessage());
    await expect.poll(() => copied.length).toBe(1);
    expect(copied[0]).toContain(slopbotLink);
    expect(copied[0]).toContain("I can earn $10");

    await closeAll();
    await openSettings(backend);
    await expect.element(nameBox()).toHaveValue("link-test");
    expect(backend.posted).toEqual([{ code: "link-test", contentType: "application/json", actor: member.githubId }]);
  });

  it("a refused login leaves the empty form without an error, and Payouts shows nothing", async () => {
    const backend = fakeBackend([{ githubId: "900000097", login: "team-test", code: null }]);
    await openSettings(backend);
    await expect.poll(() => backend.posted.length).toBe(1);
    await expect.element(nameBox()).toHaveValue("");
    await expect.element(nameBox()).toBeEnabled();
    expect({ links: shownLinks(), alert: alertText() }).toEqual({ links: [], alert: null });

    await closeAll();
    await openSettings(backend, ReferralShare);
    await expect.poll(() => backend.posted.length).toBe(2);
    expect(document.querySelector("#payouts-share")).toBeNull();
  });

  it("Payouts shows the saved link and the same messages", async () => {
    const backend = fakeBackend([{ githubId: "900000098", login: "link-test", code: "DrewBuilds" }]);
    await openSettings(backend, ReferralShare);
    await expect.element(page.getByRole("region", { name: "Know a maintainer?", exact: true })).toBeVisible();
    expect(new URL(shareLink().element().getAttribute("href") ?? "").searchParams.get("url")).toBe(`${location.origin}/referral/DrewBuilds/slopbot`);
    await expect.element(copyMessage()).toBeVisible();
    expect(backend.posted).toEqual([]);
  });
});

// spec/frontend/requestedRepos.md, "Story: See requested repos, flag one, renew or withdraw it"; spec/frontend/requestedRepos.md, "A board read keeps a ready board on screen and a failed one offers Try again"; spec/frontend/requestedRepos.md, "One flag, renew or withdraw is in flight per lifetime, a success reloads the board and a refusal changes nothing else"
describe("Requested repos", () => {
  it("member flags, renews, withdraws, and copies pitch", async () => {
    const member: Account = { githubId: "900000098", login: "link-test", code: "DrewBuilds" };
    const backend = fakeBackend([member], new Map([["acme/widgets", 2]]));
    const copied = recordClipboard();
    await openRequested(backend, "?flag=acme/widgets");

    await expect.element(page.getByRole("heading", { name: "Requested repos", level: 1 })).toBeVisible();
    await expect.element(flagRegion()).toMatchTextContent("Flag acme/widgets as a repo you'd work on?");
    await expect.poll(boardRows).toEqual([["acme/widgets", "2"]]);

    await userEvent.click(flagRegion().getByRole("button", { name: "Flag", exact: true }));
    await expect.poll(doneText).toBe("Flagged acme/widgets until Feb 20, 2027.");
    await expect.poll(boardRows).toEqual([["acme/widgets", "3"]]);
    await expect.element(yourFlags()).toMatchTextContent("acme/widgets · Counts until Feb 20, 2027");

    await userEvent.click(page.getByRole("button", { name: "Copy pitch for acme/widgets", exact: true }));
    await expect.element(page.getByText("Copied.", { exact: true })).toBeVisible();
    expect(copied).toEqual([`3 Slop contributors with merged work want to work on acme/widgets. List it free at ${location.origin}/referral/DrewBuilds`]);

    yourFlags().getByRole("button", { name: "Renew acme/widgets", exact: true }).element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => backend.flagged.length).toBe(2);
    await expect.poll(doneText).toBe("Flagged acme/widgets until Feb 20, 2027.");
    await expect.poll(boardRows).toEqual([["acme/widgets", "3"]]);

    await userEvent.click(yourFlags().getByRole("button", { name: "Withdraw acme/widgets", exact: true }));
    await expect.poll(doneText).toBe("Withdrawn your flag on acme/widgets.");
    await expect.element(yourFlags()).toMatchTextContent("You have not flagged a repo.");
    await expect.poll(boardRows).toEqual([["acme/widgets", "2"]]);

    await visit("");
    const repository = flagRegion().getByRole("textbox", { name: "Repository", exact: true });
    await userEvent.fill(repository, "https://github.com/acme/tools/pull/3");
    await userEvent.click(flagRegion().getByRole("button", { name: "Flag", exact: true }));
    await expect.poll(doneText).toBe("Flagged acme/tools until Feb 20, 2027.");
    await expect.poll(boardRows).toEqual([["acme/widgets", "2"], ["acme/tools", "1"]]);
    await userEvent.fill(repository, "tools");
    await userEvent.click(flagRegion().getByRole("button", { name: "Flag", exact: true }));
    await expect.poll(pageAlerts).toEqual(["Enter the repository as owner/name or paste its GitHub link."]);

    await visit("?flag=acme/self");
    await userEvent.click(flagRegion().getByRole("button", { name: "Flag", exact: true }));
    await expect.poll(pageAlerts).toEqual(["You cannot flag your own repository."]);
    expect({ done: doneText(), rows: boardRows() }).toEqual({ done: null, rows: [["acme/widgets", "2"], ["acme/tools", "1"]] });
    expect(backend.flagged).toEqual([
      { repo: "acme/widgets", action: "flag" },
      { repo: "acme/widgets", action: "flag" },
      { repo: "acme/widgets", action: "withdraw" },
      { repo: "acme/tools", action: "flag" },
      { repo: "acme/self", action: "flag" },
    ]);
  });

  it("signed-out visitor sees board, sign-in prompt, and pitch", async () => {
    const backend = fakeBackend([], new Map([["acme/widgets", 1]]));
    const copied = recordClipboard();
    await openRequested(backend, "?flag=acme/widgets");

    await expect.element(flagRegion()).toMatchTextContent("Sign in to flag acme/widgets as a repo you'd work on.");
    await expect.element(flagRegion().getByRole("link", { name: "Sign in with GitHub", exact: true })).toBeVisible();
    await expect.poll(boardRows).toEqual([["acme/widgets", "1"]]);
    await expect.element(yourFlags()).not.toBeInTheDocument();

    await userEvent.click(page.getByRole("button", { name: "Copy pitch for acme/widgets", exact: true }));
    await expect.poll(() => copied).toEqual([`1 Slop contributor with merged work wants to work on acme/widgets. List it free at ${location.origin}/projects/new`]);

    await visit("?flag=not-a-repo");
    await expect.poll(pageAlerts).toEqual(["Enter the repository as owner/name."]);
    expect(backend.flagged).toEqual([]);
  });
});
