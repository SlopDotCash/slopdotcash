// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { CommandBlock } from "../src/components/CommandBlock.tsx";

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

it("names the command and its copy control when the labels are blank", () => {
  const block = show(<CommandBlock command="ls" label=" " copyLabel=" " />);
  expect(block.querySelector("pre")?.getAttribute("aria-label")).toBe("Command");
  expect(block.querySelector("button")?.textContent).toContain("Copy command");
  const inline = show(
    <CommandBlock command="ls" layout="inline" label=" " copyLabel=" " copyLabels={{ ready: " ", copied: " ", failed: " " }} />,
  );
  expect(inline.querySelector("code")?.getAttribute("aria-label")).toBe("Command");
  expect(inline.querySelector("button")?.getAttribute("aria-label")).toBe("Copy command");
  expect(inline.querySelector("button")?.textContent).toContain("Copy");
});
