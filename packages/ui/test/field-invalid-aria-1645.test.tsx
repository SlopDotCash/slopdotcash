// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Input } from "../src/components/Input.tsx";
import { Select } from "../src/components/Select.tsx";
import { Textarea } from "../src/components/Textarea.tsx";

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

it("an invalid field stays aria-invalid even when the caller also passes aria-invalid", () => {
  expect(show(<Input invalid aria-invalid={false} aria-label="Name" />).querySelector("input")?.getAttribute("aria-invalid")).toBe("true");
  expect(
    show(
      <Select invalid aria-invalid={false} aria-label="Choice">
        <option>One</option>
      </Select>,
    ).querySelector("select")?.getAttribute("aria-invalid"),
  ).toBe("true");
  expect(show(<Textarea invalid aria-invalid={false} aria-label="Notes" />).querySelector("textarea")?.getAttribute("aria-invalid")).toBe("true");
});

it("a caller's own aria-invalid still shows when invalid is not set", () => {
  expect(show(<Input aria-invalid="grammar" aria-label="Name" />).querySelector("input")?.getAttribute("aria-invalid")).toBe("grammar");
  expect(show(<Input aria-label="Name" />).querySelector("input")?.getAttribute("aria-invalid")).toBeNull();
});
