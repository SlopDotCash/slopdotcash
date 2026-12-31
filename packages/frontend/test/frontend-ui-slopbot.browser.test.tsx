// spec/slopbot/cardPages.md, "Story: Save a card, see what it paid, and run the gate from the site"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { accessible, at, named, shown, site } from "./support/ui/browser.ts";

const pictures = import.meta.env.VITE_CARD_PICTURES as string | undefined;

async function picture(name: string) {
  if (pictures) await site.picture(`${pictures}/${name}.png`);
}

beforeEach(() => site.start());

afterEach(async () => {
  expect(await site.diagnostics()).toEqual({ console: [], failed: [] });
});

afterAll(() => site.stop());

describe("Offer Slopbot to a maintainer", () => {
  // spec/slopbot/cardPages.md, "Story: Save a card, see what it paid, and run the gate from the site"
  it("names the price and the provider, links the terms, and opens setup", async () => {
    const main = named("main");
    const add = named("link", "Add Slopbot to your repo", { within: main });
    await site.open("/slopbot?src=x-slopbot");
    await shown(named("heading", "Turn your pull requests into money", { level: 1 })).toMatchObject({ visible: true });
    await shown({ text: "Contributors pay you when you reject their work. Anyone new puts $5 behind their pull request. Merge it and it costs them nothing. Reject it and they pay the $5, and your project gets 75% after card fees." }).toMatchObject({ visible: true });
    await shown({ text: "Rowoon Inc. provides the card service under license from Slop Cash" }).toMatchObject({ visible: true });
    await shown({ text: "after card fees, up to $100 a month from cards. Stablecoin deposits pay US$3.75 each, with a limit of their own." }).toMatchObject({ visible: true });
    await shown({ text: "cover the limits, the wait and when payouts start." }).toMatchObject({ visible: true });
    expect(await site.read({ text: "early access" })).toMatchObject({ visible: false });
    await accessible();
    await picture("slopbot");
    await site.view(320, 800, true);
    await accessible();
    await picture("slopbot-320");
    await site.view(1280, 900, true);

    await site.click(named("link", "card terms", { within: main, exact: true }));
    await at("/slopbot/terms");
    await site.open("/slopbot");
    await site.click(named("link", "maintainer terms", { within: main, exact: true }));
    await at("/slopbot/maintainer-terms");
    await shown({ text: "Payouts have not started yet." }).toMatchObject({ visible: true });
    await site.open("/slopbot");
    await site.click(add);
    await at("/slopbot/setup");
    await shown(named("heading", "Set up your repository", { level: 1 })).toMatchObject({ visible: true });
    await shown({ text: "Sign in with GitHub to set up a repository." }).toMatchObject({ visible: true });
  });
});
