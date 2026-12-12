import { expect, test } from "vitest";
import { cn } from "../src/lib/cn.ts";

// A later token utility replaces an earlier one of the same group; leaving both
// on the element lets stylesheet order, not argument order, decide the style.
test("cn merges every token-named utility group", () => {
  expect(cn("font-medium", "font-strong")).toBe("font-strong");
  expect(cn("font-strong", "font-bold")).toBe("font-bold");
  expect(cn("font-sans", "font-strong")).toBe("font-sans font-strong");
  expect(cn("leading-body", "leading-none")).toBe("leading-none");
  expect(cn("tracking-caps", "tracking-normal")).toBe("tracking-normal");
  expect(cn("text-xl tracking-amount uppercase", "mt-3 tracking-display")).toBe("text-xl uppercase mt-3 tracking-display");
  expect(cn("z-header", "z-modal")).toBe("z-modal");
  expect(cn("z-header", "z-50")).toBe("z-50");
  expect(cn("duration-fast", "duration-slow")).toBe("duration-slow");
  expect(cn("duration-fast", "duration-200")).toBe("duration-200");
  expect(cn("ease-standard", "ease-out")).toBe("ease-out");
  expect(cn("font-sans", "font-mono")).toBe("font-mono");
  expect(cn("text-ui", "text-copy")).toBe("text-copy");
  expect(cn("text-ui", "text-primary")).toBe("text-ui text-primary");
  expect(cn("shadow-panel", "shadow-glow")).toBe("shadow-glow");
  expect(cn("rounded-chip", "rounded-card")).toBe("rounded-card");
  expect(cn("drop-shadow-sm", "drop-shadow-lg")).toBe("drop-shadow-lg");
  expect(cn("p-safe-top", "p-4")).toBe("p-4");
  expect(cn("pt-safe-top", "pt-2")).toBe("pt-2");
  expect(cn("outline-focus", "outline-4")).toBe("outline-4");
  expect(cn("outline-offset-focus", "outline-offset-2")).toBe("outline-offset-2");
});
