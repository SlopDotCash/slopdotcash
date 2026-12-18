// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Identity } from "../src/components/Identity.tsx";
import { ListItem } from "../src/components/ListItem.tsx";
import { Metric } from "../src/components/Metric.tsx";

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

it("a detail of zero is shown under an identity, a metric and a list row", () => {
  expect(show(<Identity login="ada" detail={0} />).textContent).toContain("0");
  expect(show(<Metric label="Points" value="10" detail={0} />).textContent).toContain("0");
  expect(
    show(
      <ul>
        <ListItem title="Payout" detail={0} />
      </ul>,
    ).textContent,
  ).toContain("0");
});

it("a written detail still shows, and no detail shows nothing extra", () => {
  expect(show(<Metric label="Points" value="10" detail="this month" />).textContent).toContain("this month");
  expect(show(<Metric label="Points" value="10" />).textContent).toBe("Points10");
  expect(show(<Identity login="ada" detail="" />).textContent).toBe("Aada");
});
