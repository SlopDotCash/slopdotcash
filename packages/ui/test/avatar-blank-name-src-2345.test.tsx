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

it("names the avatar and shows its initial when name and picture are blank", () => {
  const blank = show(<Avatar name=" " src="  " decorative={false} />);
  expect(blank.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("Avatar");
  expect(blank.querySelector("img")).toBeNull();
  expect(blank.textContent).toContain("?");
  const padded = show(<Avatar name="  ada" decorative={false} />);
  expect(padded.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("ada");
  expect(padded.textContent).toContain("A");
});
