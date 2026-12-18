// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { ListItem } from "../src/components/ListItem.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;

function show(node: ReactNode) {
  act(() => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.replaceChildren();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previous;
});

it("shows zero detail, trailing and action values instead of dropping them as absent", () => {
  const host = show(
    <ul>
      <ListItem title="Payouts" leading={0} detail={0} trailing={0} actions={0} />
    </ul>,
  );
  expect(host.querySelector("li")?.textContent).toBe("0Payouts000");
});

it("still leaves absent and empty slots out", () => {
  const host = show(
    <ul>
      <ListItem title="Payouts" detail="" trailing={null} />
    </ul>,
  );
  expect(host.querySelector("li")?.textContent).toBe("Payouts");
});
