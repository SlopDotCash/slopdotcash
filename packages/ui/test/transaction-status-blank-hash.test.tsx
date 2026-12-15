// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { TransactionStatus } from "../src/components/TransactionStatus.tsx";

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

const presentation = { tone: "Notice", icon: "Dot", label: "Pending" } as const;

it("shows no hash row or explorer link for blank values", () => {
  const host = show(<TransactionStatus presentation={presentation} hash="   " explorerUrl="" />);
  expect(host.querySelector("a")).toBeNull();
  expect(host.querySelector('[role="group"]')).toBeNull();
  expect(host.textContent).toContain("Pending");
});

it("trims a padded hash and explorer address, and names blank labels", () => {
  const host = show(
    <TransactionStatus presentation={presentation} hash=" 0xabc " hashLabel=" " explorerUrl=" https://example.com/tx/0xabc " explorerLabel="" />,
  );
  const link = host.querySelector("a")!;
  expect(link.getAttribute("href")).toBe("https://example.com/tx/0xabc");
  expect(link.textContent).toBe("View on explorer");
  const group = host.querySelector('[role="group"]')!;
  expect(group.getAttribute("aria-label")).toBe("Transaction hash");
  expect(group.textContent).toBe("0xabc");
});
