import { expect, test } from "vitest";
import { cn } from "../src/lib/cn.ts";

test("a later class overrides an earlier design-token class in the same group", () => {
  expect(cn("leading-body", "leading-none")).toBe("leading-none");
  expect(cn("tracking-caps", "tracking-tight")).toBe("tracking-tight");
  expect(cn("font-strong", "font-bold")).toBe("font-bold");
  expect(cn("ease-standard", "ease-in")).toBe("ease-in");
  expect(cn("duration-fast", "duration-300")).toBe("duration-300");
  expect(cn("duration-300", "duration-fast")).toBe("duration-fast");
  expect(cn("z-header", "z-10")).toBe("z-10");
  expect(cn("z-10", "z-modal")).toBe("z-modal");
  expect(cn("motion-safe:duration-fast", "motion-safe:duration-300")).toBe("motion-safe:duration-300");
  expect(cn("font-sans", "font-strong")).toBe("font-sans font-strong");
});
