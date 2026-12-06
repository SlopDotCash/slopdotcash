import { expect, fn, screen, userEvent } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { ClosureConsentProps } from "./ClosureConsent.tsx";

const onChange = fn();
const onScopeChange = fn();

export const meta: ComponentMeta<ClosureConsentProps> = {
  args: { value: "false", onChange, scope: "slop_only", onScopeChange },
  examples: { Saved: { value: "true" }, NotExactlyYes: { value: "yes" } },
  play: {
    // spec/backend/closureConsent.md, "The new form starts unchecked and an existing form reflects only its exact saved setting"
    Default: async () => {
      onChange.mockClear();
      const box = screen.getByRole("checkbox", { name: "Slopbot may close Slop-skill PRs · authors can appeal" });
      await expect(box.getAttribute("aria-checked")).toBe("false");
      await userEvent.click(box);
      await expect(onChange).toHaveBeenCalledWith("true");
    },
    // spec/backend/closureConsent.md, "The new form starts unchecked and an existing form reflects only its exact saved setting"; spec/backend/closureConsent.md, "Automatic closure covers slop.cash pull requests by default unless the maintainer opts into closing all pull requests"
    Saved: async () => {
      await expect(screen.getByRole("checkbox", { name: "Slopbot may close Slop-skill PRs · authors can appeal" }).getAttribute("aria-checked")).toBe("true");
      await expect(screen.getByRole("checkbox", { name: "Also allow closing non-slop.cash PRs (default: slop.cash PRs only)" }).getAttribute("aria-checked")).toBe("false");
    },
    // spec/backend/closureConsent.md, "The new form starts unchecked and an existing form reflects only its exact saved setting"
    NotExactlyYes: async () => {
      await expect(screen.getByRole("checkbox", { name: "Slopbot may close Slop-skill PRs · authors can appeal" }).getAttribute("aria-checked")).toBe("false");
    },
  },
};
