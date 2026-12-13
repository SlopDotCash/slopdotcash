// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { TransactionStatus } from "../src/components/TransactionStatus.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

describe("TransactionStatus", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;
  const render = (node: ReactNode) => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root?.render(node);
    });
    return container;
  };
  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = undefined;
    container = undefined;
  });

  it(`shows no hash row or explorer link for blank values, and both for named ones (spec/ui/status.md, "A presentation is a tone, an icon and a word")`, () => {
    const presentation = { tone: "Notice", icon: "Dot", label: "Pending" } as const;
    const blank = render(<TransactionStatus presentation={presentation} hash="  " explorerUrl="" />);
    expect(blank.textContent).toContain("Pending");
    expect(blank.textContent).not.toContain("View on explorer");
    expect(blank.querySelector("a")).toBeNull();
    expect(blank.querySelector("button")).toBeNull();
    const named = render(<TransactionStatus presentation={presentation} hash="0xabc" explorerUrl="https://example.com/tx/0xabc" />);
    expect(named.textContent).toContain("0xabc");
    expect(named.querySelector("a")?.getAttribute("href")).toBe("https://example.com/tx/0xabc");
  });
});
