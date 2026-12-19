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

it("shows the initial when the picture is blank and the name is padded", () => {
  const host = show(<Avatar name=" ada" src="  " />);
  expect(host.querySelector("img")).toBeNull();
  expect(host.textContent).toBe("A");
  const named = show(<Avatar name=" Ada " decorative={false} />);
  expect(named.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("Ada");
});
