// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { Address } from "../src/components/Address.tsx";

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

it("shows and copies the address without its padding and keeps its names", async () => {
  const onCopy = vi.fn(async () => {});
  const host = show(<Address value=" 0xabc " label=" " copyLabel=" " onCopy={onCopy} />);
  const group = host.querySelector('[role="group"]')!;
  expect(group.getAttribute("aria-label")).toBe("Address");
  expect(group.textContent).toBe("0xabc");
  const button = host.querySelector("button")!;
  expect(button.getAttribute("aria-label")).toBe("Copy address");
  await act(async () => {
    button.click();
  });
  expect(onCopy).toHaveBeenCalledWith("0xabc");
});
