import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";
import tokens from "@repo/design-system/tokens.json" with { type: "json" };

const groups: Record<string, unknown> = tokens;
const names = (group: string) => Object.keys(groups[group] ?? {});
const motionNames = (key: string) => Object.keys(((groups.motion ?? {}) as Record<string, Record<string, unknown>>)[key] ?? {});
// Every token group generate.ts turns into utilities is named here, so a later
// token utility replaces an earlier one instead of both reaching the element,
// where stylesheet order rather than argument order would decide.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: names("text"), radius: names("rounded"), shadow: names("shadow"), blur: names("blur"), animate: names("animate"),
      font: names("font"), "font-weight": names("weight"), leading: names("leading"), tracking: names("tracking"),
      ease: motionNames("ease"),
      // generate.ts always emits --spacing-safe-<side> for the four sides, plus any tokens.safe sides.
      spacing: ["safe-top", "safe-bottom", "safe-left", "safe-right", ...names("safe").map((side) => `safe-${side}`)],
    },
    classGroups: {
      z: [{ z: names("z") }], duration: [{ duration: motionNames("duration") }],
      // generate.ts emits --outline-width-focus / --outline-offset-focus from tokens.focus.
      "outline-w": [{ outline: ["focus"] }], "outline-offset": [{ "outline-offset": ["focus"] }],
    },
  },
});

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export const inactive = "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50";

export const target = "relative after:absolute after:top-1/2 after:left-1/2 after:size-full after:min-h-11 after:min-w-11 after:-translate-1/2";

export const childFocusRing = "*:outline-none *:focus-visible:ring-2 *:focus-visible:ring-ring *:focus-visible:ring-offset-2 *:focus-visible:ring-offset-background";
export const childTarget = "*:relative *:after:absolute *:after:top-1/2 *:after:left-1/2 *:after:size-full *:after:min-h-11 *:after:min-w-11 *:after:-translate-1/2";
export const holdsControl =
  "has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background has-disabled:pointer-events-none has-disabled:opacity-50 has-aria-disabled:pointer-events-none has-aria-disabled:opacity-50";
