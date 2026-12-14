// @vitest-environment happy-dom
// spec/ui/controls.md, "An invalid field is described by its error, then its hint"
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Field, Input } from "../src/index.ts";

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

it("points the label at a control that carries its own id, keeping its description beside the error and hint", () => {
  const host = show(
    <>
      <p id="given-note">Given note</p>
      <Field label="Name" error="Required" hint="As on the account">
        <Input id="given-name" aria-describedby="given-note" aria-invalid={false} />
      </Field>
    </>,
  );
  const label = host.querySelector("label")!;
  const input = host.querySelector<HTMLInputElement>("input")!;
  expect(input.id).toBe("given-name");
  expect(label.htmlFor).toBe("given-name");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  const describedBy = (input.getAttribute("aria-describedby") ?? "").split(" ");
  expect(describedBy[0]).toBe("given-note");
  expect(describedBy).toHaveLength(3);
  expect(describedBy.slice(1).map((id) => document.getElementById(id)?.textContent)).toEqual(["Required", "As on the account"]);
});

it("gives a control with a blank id the generated id its label points at", () => {
  const host = show(
    <Field label="Name">
      <Input id="" />
    </Field>,
  );
  const label = host.querySelector("label")!;
  const input = host.querySelector<HTMLInputElement>("input")!;
  expect(input.id).not.toBe("");
  expect(label.htmlFor).toBe(input.id);
});
