// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { AccountMenu } from "../src/components/AccountMenu.tsx";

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

it("names the trigger when the login and points are blank", () => {
  const blank = show(<AccountMenu login=" " avatarUrl=" " points=" " signOutLabel=" " onSignOut={() => {}} />);
  const trigger = blank.querySelector("button");
  expect(trigger?.textContent).toContain("Account");
  expect(blank.querySelector("img")).toBeNull();
  const padded = show(<AccountMenu login=" ada " points=" 12 " onSignOut={() => {}} />);
  expect(padded.querySelector("button")?.textContent).toContain("ada");
  expect(padded.querySelector("button")?.textContent).toContain("12");
  expect(padded.querySelector("button")?.textContent).not.toContain("  ada  ");
});
