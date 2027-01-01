import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";
import tokens from "@repo/design-system/tokens.json" with { type: "json" };

const groups: Record<string, unknown> = tokens;
const names = (group: string) => Object.keys(groups[group] ?? {});
const twMerge = extendTailwindMerge({
  extend: {
    theme: { text: names("text"), radius: names("rounded"), shadow: names("shadow"), blur: names("blur"), animate: names("animate") },
  },
});

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background forced-colors:focus-visible:outline-solid forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-offset-2";

export const inactive = "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50";

export const target = "relative after:absolute after:top-1/2 after:left-1/2 after:size-full after:min-h-11 after:min-w-11 after:-translate-1/2";

export const childFocusRing = "*:outline-none *:focus-visible:ring-2 *:focus-visible:ring-ring *:focus-visible:ring-offset-2 *:focus-visible:ring-offset-background *:forced-colors:focus-visible:outline-solid *:forced-colors:focus-visible:outline-2 *:forced-colors:focus-visible:outline-offset-2";
export const childTarget = "*:relative *:after:absolute *:after:top-1/2 *:after:left-1/2 *:after:size-full *:after:min-h-11 *:after:min-w-11 *:after:-translate-1/2";
export const holdsControl =
  "has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background has-disabled:pointer-events-none has-disabled:opacity-50 has-aria-disabled:pointer-events-none has-aria-disabled:opacity-50 forced-colors:has-focus-visible:outline-solid forced-colors:has-focus-visible:outline-2 forced-colors:has-focus-visible:outline-offset-2";
