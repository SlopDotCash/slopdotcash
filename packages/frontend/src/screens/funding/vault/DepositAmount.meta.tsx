import { expect, fn, screen, userEvent } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { DepositAmountProps } from "./DepositAmount.tsx";

const onChoose = fn();
const onAmount = fn();
const suggested = [
  { label: "1 month", amount: "1000" },
  { label: "3 months", amount: "3000" },
];

export const meta: ComponentMeta<DepositAmountProps> = {
  args: { suggested, chosen: "1 month", amount: "1000", onChoose, onAmount },
  examples: { Another: { chosen: undefined, amount: "50" }, Plain: { suggested: [], chosen: undefined, amount: "" }, Waiting: { disabled: true } },
  play: {
    // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
    Default: async () => {
      onChoose.mockClear();
      await userEvent.click(screen.getByRole("radio", { name: "3 months" }));
      await userEvent.click(screen.getByRole("radio", { name: "Another amount" }));
      await expect(onChoose.mock.calls).toEqual([["3 months"], [undefined]]);
    },
    // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
    Another: async () => {
      await expect([screen.getByRole("radio", { name: "Another amount", checked: true }).tagName, screen.getByRole("textbox", { name: "Token amount" })]).toEqual(["BUTTON", expect.objectContaining({ value: "50" })]);
    },
    // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
    Plain: async () => {
      await expect([screen.queryByRole("radiogroup"), screen.getByRole("textbox", { name: "Token amount" })]).toEqual([null, expect.objectContaining({ value: "" })]);
    },
  },
};
