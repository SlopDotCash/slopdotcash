import { Alert, Button } from "@repo/ui";
import { expect, screen } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { FundPoolViewProps } from "./FundPoolView.tsx";
import { amountStep, checking, depositStep, finished, lockLater, lockNow, nextMonth, running, vaultStep, walletStep } from "./fixtures.ts";

const slot = (label: string) => (
  <Button className="self-start" type="button">
    {label}
  </Button>
);
const current = () => screen.getAllByRole("listitem").find((item) => item.getAttribute("aria-current") === "step")?.textContent;

export const meta: ComponentMeta<FundPoolViewProps> = {
  args: { name: "nanoui", projectHref: "/projects/nanoui", settingsHref: "/projects/nanoui/manage", told: walletStep, setup: slot("Connect wallet"), onEditAmount: () => undefined },
  examples: {
    Amount: { told: amountStep, setup: undefined, amount: slot("Save amount") },
    Paused: { told: amountStep, setup: undefined, amount: slot("Save amount"), paused: true },
    Vault: { told: vaultStep, setup: slot("Create vault") },
    Deposit: { told: depositStep, setup: undefined, deposit: slot("Review deposit") },
    LockLater: { told: lockLater, setup: undefined },
    LockNow: { told: lockNow, setup: undefined, lock: slot("Review lock") },
    Finished: { told: finished, setup: undefined },
    Checking: { told: checking, setup: undefined },
    NextMonth: { told: nextMonth, setup: undefined, deposit: slot("Review deposit") },
    Running: { told: running, setup: undefined },
    Reading: { told: undefined, setup: undefined, reading: <Alert variant="info">Reading the new vault's balance. This can take a few minutes.</Alert> },
  },
  play: {
    // spec/frontend/fundPool.md, "The page shows the first unfinished step"
    Default: async () => {
      await expect([screen.getByText("Step 2").tagName, current()?.includes("This wallet will own the vault."), screen.getAllByRole("img", { name: "Done" }).length]).toEqual(["P", true, 1]);
      await expect(screen.getByText("Deposit by December 31, 7:00 PM for January to count.")).toBeTruthy();
    },
    // spec/frontend/fundPool.md, "The page shows the first unfinished step"
    LockLater: async () => {
      await expect(screen.getByText("Step 5 of 5")).toBeTruthy();
      await expect(screen.getByText("The money is in. Come back on December 31, 7:00 PM to lock January.")).toBeTruthy();
    },
    // spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"
    Finished: async () => {
      await expect([screen.getByRole("heading", { name: "Ready for January" }).tagName, screen.getByText("Withdrawing before January begins would undo this.").tagName, screen.queryByText(/is funded/u)]).toEqual(["H2", "P", null]);
    },
    // spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"
    NextMonth: async () => {
      await expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toEqual(["Fund nanoui's pool", "December is funded.", "Deposit for January"]);
      await expect(screen.getByText("You can stop here and come back before December 31, 7:00 PM.")).toBeTruthy();
    },
    // spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"
    Checking: async () => {
      await expect([screen.getByRole("heading", { name: "The money is in. December is being checked." }).tagName, screen.queryByText(/Ready for|is funded/u)]).toEqual(["H2", null]);
    },
    // spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"
    Running: async () => {
      await expect([screen.getByRole("heading", { name: "December is funded." }).textContent, screen.getByRole("heading", { name: "Ready for January" }).tagName]).toEqual(["December is funded.", "H2"]);
    },
  },
};
