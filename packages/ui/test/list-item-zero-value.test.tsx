// @vitest-environment happy-dom
// spec/ui/index.md, "Each control kind has one primitive, and every component has stories"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { ListItem } from "../src/index.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("a list item shows a zero detail, trailing value and action", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => {
    root.render(
      <ul>
        <ListItem title="Payout" leading={0} detail={0} trailing={0} actions={0} />
      </ul>,
    );
  });
  expect(host.querySelectorAll("li > div")).toHaveLength(4);
  expect(host.textContent).toBe("0Payout000");
  act(() => {
    root.unmount();
  });
});
