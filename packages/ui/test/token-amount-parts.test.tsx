// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { TokenAmount } from "../src/index.ts";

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

it("shows no gross or fee row for a blank part, and keeps real parts", () => {
  const blank = show(<TokenAmount value="0.90" symbol="USDC" gross="" fee="  " />);
  expect(blank.querySelector("dl")).toBeNull();
  const real = show(<TokenAmount value="0.90" symbol="USDC" gross="1.00" fee="0.10" />);
  expect([...real.querySelectorAll("dt")].map((node) => node.textContent)).toEqual(["Gross", "Fee"]);
  expect([...real.querySelectorAll("dd")].map((node) => node.textContent)).toEqual(["1.00", "0.10"]);
});
