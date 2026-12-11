import { expect, screen, userEvent } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { terms } from "./fixtures.ts";
import type { ProgramTerms } from "./terms.schema.ts";

export const meta: ComponentMeta<{ terms: ProgramTerms }> = {
  args: { terms },
  examples: { FragmentReopen: {} },
  play: {
    // spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
    FragmentReopen: async () => {
      await userEvent.click(screen.getByText("Terms", { selector: "summary" }));
      await userEvent.click(screen.getByText("Terms", { selector: "summary" }));
      await expect(screen.queryByRole("region", { name: "Terms" })).toBeNull();
      try {
        window.location.hash = "security-terms";
        await expect(await screen.findByRole("region", { name: "Terms" })).toBeVisible();
      } finally {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }
    },
  },
};
