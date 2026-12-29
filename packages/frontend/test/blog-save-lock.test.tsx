// @vitest-environment happy-dom
// spec/frontend/blog.md, "One save is in flight at a time, a success reloads the post and a refusal keeps the form"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { BlogEditor } from "../src/screens/blog/BlogManage.tsx";
import type { BlogScreen } from "../src/screens/blog/flow.vibe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const view = (writing: boolean): BlogScreen => ({
  target: { view: "BlogEditor", id: undefined },
  page: { lifetime: 1, reading: 1, read: "ReadReady", loading: false, writing, notice: "NoNotice", uploading: false, sentParts: 0, totalParts: 0 },
  posts: undefined,
  post: undefined,
  done: undefined,
  problem: undefined,
});

it("locks the blog form while a save is in flight", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const render = (writing: boolean) => {
    act(() => {
      root.render(<BlogEditor view={view(writing)} onSave={() => {}} onAct={() => {}} onUpload={() => Promise.resolve(undefined)} onRetry={() => {}} />);
    });
  };
  render(false);
  const title = host.querySelector<HTMLInputElement>("form input");
  if (title === null) throw new Error("title field missing");
  expect(title.disabled).toBe(false);
  render(true);
  expect(title.disabled).toBe(true);
  const block = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Block 1 text"]');
  expect(block?.disabled).toBe(true);
  act(() => {
    root.unmount();
  });
  host.remove();
});
