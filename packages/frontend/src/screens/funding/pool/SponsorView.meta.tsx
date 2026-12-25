import { Alert, Button } from "@repo/ui";
import { expect, screen } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { sponsorAsked, sponsorCovered, sponsorFunded, sponsorKeepsMore, sponsorLater, sponsorLocks, sponsorNoAmount } from "./fixtures.ts";
import type { SponsorViewProps } from "./SponsorView.tsx";

const form = (
  <Button className="self-start" type="button">
    Review deposit
  </Button>
);
const hash = `0x${"ab".repeat(32)}`;
const lockLine = "The owner still has to lock the month before it counts.";

export const meta: ComponentMeta<SponsorViewProps> = {
  args: { name: "nanoui", projectHref: "/projects/nanoui", owner: "0x1111111111111111111111111111111111111111", told: sponsorAsked, deposit: form },
  examples: {
    Covered: { told: sponsorCovered },
    Locks: { told: sponsorLocks, awaitsLock: true },
    Funded: { told: sponsorFunded },
    NoAmount: { told: sponsorNoAmount, deposit: undefined },
    Reading: { told: undefined, deposit: undefined, reading: <Alert variant="info">The vault's balance is being read, so nothing is asked for yet.</Alert> },
    Thanks: { told: undefined, deposit: undefined, thanks: true, awaitsLock: true, onAgain: undefined, transaction: { hash, url: `https://basescan.org/tx/${hash}` } },
    LaterMonths: { told: sponsorLater },
    KeepsMore: { told: sponsorKeepsMore },
    Closed: { told: undefined, closed: <p>This project is not open for funding yet.</p>, deposit: undefined },
    ThanksCounted: { told: sponsorCovered, deposit: undefined, thanks: true, onAgain: () => undefined },
  },
  play: {
    // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
    Default: async () => {
      await expect([screen.getByText("3,000 USDC for January to March").tagName, screen.getByText("1,000 USDC a month on Base").tagName, screen.getByText("Deposit by December 31, 7:00 PM for January to count.").tagName, screen.queryByText(lockLine)]).toEqual(["SPAN", "DD", "P", null]);
    },
    // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
    Covered: async () => {
      await expect([screen.getByText("January is covered. You can still add to the pool.").tagName, screen.queryByText(/Deposit by|funded/u)]).toEqual(["P", null]);
    },
    // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
    Locks: async () => {
      await expect([screen.getByText(lockLine).tagName, screen.queryByText(/come back/u)]).toEqual(["P", null]);
    },
    // spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"
    Funded: async () => {
      await expect([screen.getByText("December is funded.").tagName, screen.getByText("1,000 USDC for January").tagName]).toEqual(["P", "SPAN"]);
    },
    // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
    NoAmount: async () => {
      await expect([screen.getByText(/This project is not open for funding yet/u).textContent, screen.queryByText(/covered/u)]).toEqual(["This project is not open for funding yet. It has no monthly amount for January.", null]);
    },
    // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
    Thanks: async () => {
      await expect([screen.getByRole("group", { name: "Transaction" }).textContent, screen.getByRole("link", { name: /View on explorer/u }).getAttribute("href")]).toEqual([hash, `https://basescan.org/tx/${hash}`]);
      await expect([screen.getByRole("heading", { name: "Thank you. The pool now holds your deposit." }).tagName, screen.getByText(lockLine).tagName, screen.queryByRole("button", { name: "Make another deposit" }), screen.queryByText(/funded/u)]).toEqual(["H2", "P", null, null]);
    },
    // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
    LaterMonths: async () => {
      await expect([screen.getByText("January is covered. This money is for February to March.").tagName, screen.getByText("2,000 USDC for February to March").tagName, screen.queryByText(/Deposit by/u)]).toEqual(["P", "SPAN", null]);
    },
    // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
    KeepsMore: async () => {
      await expect([screen.getByText("2,000 USDC for January").tagName, screen.getByText("1,000 USDC of it keeps December covered.").tagName]).toEqual(["SPAN", "P"]);
    },
    // spec/frontend/fundPool.md, "The owner sees every step, a sponsor only a deposit into an active project's vault"
    Closed: async () => {
      await expect([screen.getByText("This project is not open for funding yet.").tagName, screen.queryByRole("button", { name: "Review deposit" }), screen.queryByText(/Asked for|Monthly amount/u)]).toEqual(["P", null, null]);
    },
    // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
    ThanksCounted: async () => {
      await expect([screen.getByRole("button", { name: "Make another deposit" }).tagName, screen.queryByText(/covered/u)]).toEqual(["BUTTON", null]);
    },
  },
};
