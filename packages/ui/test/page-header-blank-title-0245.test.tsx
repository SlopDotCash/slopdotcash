// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { PageHeader } from "../src/components/PageHeader.tsx";

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

afterEach(() => {
  document.body.replaceChildren();
});

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(node);
  });
  return host;
}

it("heads the page when the title is blank", () => {
  const host = show(<PageHeader title=" " eyebrow=" " lead=" " />);
  expect(host.querySelector("h1")?.textContent).toBe("Page");
  expect(host.querySelector("p")).toBeNull();
  expect(host.textContent).toBe("Page");
  const padded = show(<PageHeader title=" Projects " eyebrow=" Home " lead=" Every project " />);
  expect(padded.querySelector("h1")?.textContent).toBe("Projects");
  expect(padded.querySelector("p")?.textContent).toBe("Every project");
  expect(padded.textContent).toContain("Home");
});
