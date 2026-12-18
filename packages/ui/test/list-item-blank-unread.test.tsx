// spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"
// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { ListItem } from "../src/index.ts";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;
function show(node: ReactNode) {
  act(() => { root?.unmount(); });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}
beforeAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.replaceChildren(); });
afterAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = previous; });

it("a blank ListItem unread label still says the row is unread in words", () => {
  const host = show(<ul><ListItem title="Payout" unread unreadLabel="   " /></ul>);
  expect(host.querySelector(".sr-only")?.textContent).toBe("Unread");

  const named = show(<ul><ListItem title="Payout" unread unreadLabel="New" /></ul>);
  expect(named.querySelector(".sr-only")?.textContent).toBe("New");

  const read = show(<ul><ListItem title="Payout" unreadLabel="   " /></ul>);
  expect(read.querySelector(".sr-only")).toBeNull();
});
