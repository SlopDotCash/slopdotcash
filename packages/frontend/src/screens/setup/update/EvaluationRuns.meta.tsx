import { expect, fn, screen, userEvent } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { EvaluationRunsProps } from "./EvaluationRuns.tsx";

const onChange = fn();

export const meta: ComponentMeta<EvaluationRunsProps> = {
  args: { value: "false", onChange },
  examples: {
    Accepted: { value: "true" },
  },
  play: {
    // spec/backend/evaluationOptIn.md, "The settings control shows only the saved Yes and saves the owner's choice"
    Default: async () => {
      onChange.mockClear();
      const box = screen.getByRole("checkbox", { name: "Accept evaluation runs · Slopbot labels them slopbot:evaluation" });
      await expect(box.getAttribute("aria-checked")).toBe("false");
      await userEvent.click(box);
      await expect(onChange).toHaveBeenCalledWith("true");
    },
    // spec/backend/evaluationOptIn.md, "The settings control shows only the saved Yes and saves the owner's choice"
    Accepted: async () => {
      onChange.mockClear();
      const box = screen.getByRole("checkbox", { name: "Accept evaluation runs · Slopbot labels them slopbot:evaluation" });
      await expect(box.getAttribute("aria-checked")).toBe("true");
      await userEvent.click(box);
      await expect(onChange).toHaveBeenCalledWith("false");
    },
  },
};
