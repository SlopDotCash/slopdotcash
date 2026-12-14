// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { CodeBlock } from "../src/components/CodeBlock.tsx";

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

it("does not let a blank label erase the name given by aria-label", () => {
  const host = show(<CodeBlock code="pnpm install" label="   " aria-label="Install command" />);
  const block = host.querySelector("pre")!;
  expect(block.getAttribute("aria-labelledby")).toBeNull();
  expect(block.getAttribute("aria-label")).toBe("Install command");
  expect(host.querySelector("span")).toBeNull();
});

it("keeps a caller's aria-labelledby when the label is blank", () => {
  const host = show(
    <>
      <span id="install-name">Install</span>
      <CodeBlock code="pnpm install" label="" aria-labelledby="install-name" />
    </>,
  );
  expect(host.querySelector("pre")!.getAttribute("aria-labelledby")).toBe("install-name");
});

it("names the block by its label when the label has words", () => {
  const host = show(<CodeBlock code="pnpm install" label="Install command" />);
  const block = host.querySelector("pre")!;
  const labelledBy = block.getAttribute("aria-labelledby");
  expect(labelledBy).not.toBeNull();
  expect(document.getElementById(labelledBy!)?.textContent).toBe("Install command");
});
