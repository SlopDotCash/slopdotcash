// @vitest-environment happy-dom
// spec/backend/wantedItems.md, "Story: Post the work a project wants on Slop"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { TextField } from "../src/screens/setup/fields/ProjectFields.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("locks the wanted-work title and description fields while a send is in flight", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const render = (busy: boolean) => {
    act(() => {
      root.render(
        <>
          <TextField label="Title" name="wantedTitle" value="Fix it" disabled={busy} onChange={() => {}} />
          <TextField label="Description" name="wantedDescription" multiline value="Details" disabled={busy} onChange={() => {}} />
        </>,
      );
    });
  };
  render(false);
  const fields = [...host.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")];
  expect(fields).toHaveLength(2);
  expect(fields.every((field) => !field.disabled)).toBe(true);
  render(true);
  expect(fields.every((field) => field.disabled)).toBe(true);
  act(() => {
    root.unmount();
  });
  host.remove();
});
