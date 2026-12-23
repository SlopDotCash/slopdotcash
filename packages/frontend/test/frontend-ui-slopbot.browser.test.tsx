// spec/backend/slopbotEarlyAccess.md, "Story: Ask for Slopbot early access"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { accessible, at, named, shown, site } from "./support/ui/browser.ts";

const maintainer = { id: 2301, login: "octo-sam" } as const;

beforeEach(async () => {
  await site.start();
  await site.user(maintainer.id, maintainer.login);
});

afterEach(async () => {
  expect(await site.diagnostics()).toEqual({ console: [], failed: [] });
});

afterAll(() => site.stop());

describe("Ask for Slopbot early access", () => {
  // spec/backend/slopbotEarlyAccess.md, "A signed-in member joins once per public repository, and joining turns nothing on"; spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
  it("a signed-out maintainer names a repository, signs in and joins with the arrival source", async () => {
    await site.repository({ id: 7401, owner: maintainer.login, name: "tool", fork: false, archived: false, license: "MIT", files: {} });
    await site.github(maintainer.login);
    await site.open("/slopbot?src=x-slopbot");
    await shown(named("heading", "Keep junk pull requests out of your repo", { level: 1 })).toMatchObject({ visible: true });
    await accessible();

    const repo = named("textbox", "Your GitHub repo");
    const join = named("button", "Join early access");
    await site.fill(repo, "not a repo");
    await site.click(join);
    await shown({ text: "Enter the repository as owner/name or paste its GitHub link." }).toMatchObject({ visible: true });

    await site.fill(repo, `https://github.com/${maintainer.login}/tool`);
    await site.click(join);
    await shown(named("heading", "Log in", { level: 1 })).toMatchObject({ visible: true });
    await site.click(named("button", "Continue with GitHub"));
    await at(`/slopbot?repo=${encodeURIComponent(`${maintainer.login}/tool`)}`);
    await shown(named("button", maintainer.login, { exact: false })).toMatchObject({ visible: true });
    await site.click(join);
    await shown({ text: `${maintainer.login}/tool is on the list. We'll let you know when it's ready.` }).toMatchObject({ visible: true });

    expect(await site.sql("SELECT github_id, full_name, owns_repo, source FROM slopbot_early_access")).toEqual([
      { github_id: String(maintainer.id), full_name: `${maintainer.login}/tool`, owns_repo: 1, source: "x-slopbot" },
    ]);
  });
});
