// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { TransactionStatus } from "../src/components/TransactionStatus.tsx";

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

it("shows no empty hash or self-pointing explorer link", () => {
  const presentation = { tone: "Neutral", icon: "Clock", label: "Pending" } as const;
  const blank = show(<TransactionStatus presentation={presentation} hash=" " explorerUrl="  " hashLabel=" " explorerLabel=" " />);
  expect(blank.querySelector("a")).toBeNull();
  expect(blank.querySelector("button")).toBeNull();
  const given = show(
    <TransactionStatus presentation={presentation} hash=" 0xabc " explorerUrl=" https://example.com/tx/0xabc " hashLabel=" " explorerLabel=" " />,
  );
  const link = given.querySelector("a");
  expect(link?.getAttribute("href")).toBe("https://example.com/tx/0xabc");
  expect(link?.textContent).toBe("View on explorer");
  expect(given.textContent).toContain("0xabc");
  expect(given.querySelector("button")?.getAttribute("aria-label")).toBe("Copy transaction hash");
});
