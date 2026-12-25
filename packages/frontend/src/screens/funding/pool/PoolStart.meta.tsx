import { expect, fn, screen, userEvent } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { PoolStartProps } from "./PoolStart.tsx";

const onRetry = fn();
const asked = "Only a repository administrator on GitHub, or the account this project is listed under, can set up its vault.";

export const meta: ComponentMeta<PoolStartProps> = {
  args: { slug: "nanoui", amountSaved: false, access: { kind: "Owner" }, onRetry },
  examples: {
    AmountSaved: { amountSaved: true },
    NotOwner: { access: { kind: "NotOwner", message: asked } },
    Checking: { access: undefined },
    Unchecked: { access: { kind: "Failed", message: "Your access to this project's vault could not be checked. Retry." } },
  },
  play: {
    // spec/frontend/fundPool.md, "Every way into a pool leads to this page"
    Default: async () => {
      await expect(screen.getByRole("link", { name: "Set up a paid pool" }).getAttribute("href")).toBe("/projects/nanoui/fund");
    },
    // spec/frontend/fundPool.md, "Every way into a pool leads to this page"
    NotOwner: async () => {
      await expect([screen.getByText(asked).tagName, screen.queryByRole("link")]).toEqual(["P", null]);
    },
    // spec/frontend/fundPool.md, "Every way into a pool leads to this page"
    Unchecked: async () => {
      onRetry.mockClear();
      await userEvent.click(screen.getByRole("button", { name: "Retry" }));
      await expect([onRetry.mock.calls.length, screen.queryByRole("link")]).toEqual([1, null]);
    },
  },
};
