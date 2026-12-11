import { expect, screen, userEvent, waitFor } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { terms } from "./fixtures.ts";
import type { ProgramTerms } from "./terms.schema.ts";

export const meta: ComponentMeta<{ terms: ProgramTerms }> = {
  args: { terms },
  examples: { FragmentReopen: {} },
  play: {
    // spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
    FragmentReopen: async () => {
      const summary = screen.getByText("Terms", { selector: "summary" });
      await userEvent.click(summary);
      await userEvent.click(summary);
      await waitFor(() => expect(summary.closest("details")).not.toHaveAttribute("open"));
      await expect(screen.getByRole("region", { name: "Terms" })).not.toBeVisible();
      try {
        window.location.hash = "security-terms";
        await waitFor(() => expect(summary.closest("details")).toHaveAttribute("open"));
        await expect(screen.getByRole("region", { name: "Terms" })).toBeVisible();
      } finally {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }
    },
  },
};
