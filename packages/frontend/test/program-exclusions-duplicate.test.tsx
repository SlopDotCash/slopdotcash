// @vitest-environment happy-dom
// spec/security/terms.md, "Exclusions are frozen with the terms and stay advice"
import { SECURITY_DEFAULT_EXCLUSIONS } from "@repo/security/client";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ProgramExclusions } from "../src/screens/security/program/ProgramExclusions.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

describe("program exclusions", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  const render = async (excludedFindings?: ReadonlyArray<string>) => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(() => Promise.resolve().then(() => root?.render(<ProgramExclusions scope={{ excludedFindings }} />)));
    return container;
  };
  const lists = (el: HTMLElement) =>
    [...el.querySelectorAll("ul")].map((ul) => [...ul.querySelectorAll("li")].map((li) => li.textContent));

  afterEach(async () => {
    await act(() => Promise.resolve().then(() => root?.unmount()));
    container?.remove();
    root = undefined;
    container = undefined;
  });

  it("shows the defaults beside the owner's own lines (spec/security/terms.md, \"Exclusions are frozen with the terms and stay advice\")", async () => {
    const el = await render(["Reports filed before this program opened"]);
    expect(lists(el)).toEqual([[...SECURITY_DEFAULT_EXCLUSIONS], ["Reports filed before this program opened"]]);
  });

  it("does not show an owner line that repeats a default a second time (spec/security/terms.md, \"Exclusions are frozen with the terms and stay advice\")", async () => {
    const repeated = SECURITY_DEFAULT_EXCLUSIONS[3] ?? "";
    const el = await render([repeated.toLowerCase(), "Reports filed before this program opened"]);
    expect(lists(el)).toEqual([[...SECURITY_DEFAULT_EXCLUSIONS], ["Reports filed before this program opened"]]);
  });

  it("shows an owner line repeated in another case, or padded, only once and skips blank lines", async () => {
    const el = await render(["Rounding dust", "rounding dust", "  ROUNDING DUST  ", "   ", "Reports filed before this program opened"]);
    expect(lists(el)).toEqual([[...SECURITY_DEFAULT_EXCLUSIONS], ["Rounding dust", "Reports filed before this program opened"]]);
  });
});
