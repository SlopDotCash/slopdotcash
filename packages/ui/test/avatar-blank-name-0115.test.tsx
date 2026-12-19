// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Avatar } from "../src/components/Avatar.tsx";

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

it("shows an initial and a name when the name is blank", () => {
  const blank = show(<Avatar name=" " src=" " size={" LG " as never} decorative={false} />);
  expect(blank.firstElementChild?.getAttribute("aria-label")).toBe("Avatar");
  expect(blank.firstElementChild?.className).toContain("size-16");
  expect(blank.querySelector("img")).toBeNull();
  expect(blank.textContent).toBe("A");
  const padded = show(<Avatar name=" octocat " decorative={false} />);
  expect(padded.firstElementChild?.getAttribute("aria-label")).toBe("octocat");
  expect(padded.textContent).toBe("O");
});
