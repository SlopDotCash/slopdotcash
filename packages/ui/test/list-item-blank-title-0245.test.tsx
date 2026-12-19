// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { ListItem } from "../src/components/ListItem.tsx";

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

it("says what a row with a blank title is", () => {
  const host = show(
    <ul>
      <ListItem title=" " detail=" " unread unreadLabel=" " />
    </ul>,
  );
  expect(host.querySelector("li")?.textContent).toBe("UnreadItem");
  const padded = show(
    <ul>
      <ListItem title=" Payout " detail=" 2 USDC " />
    </ul>,
  );
  expect(padded.querySelector("li")?.textContent).toBe("Payout2 USDC");
});
