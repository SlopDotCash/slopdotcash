import { expect, fn, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { PaginationProps } from "./Pagination.tsx";

const onSend = fn();

const press = async (canvasElement: HTMLElement) => {
  onSend.mockClear();
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole("button", { name: "Previous page" }), { pointerEventsCheck: 0 });
  await userEvent.click(canvas.getByRole("button", { name: "Next page" }), { pointerEventsCheck: 0 });
  return onSend.mock.calls;
};

export const meta: ComponentMeta<PaginationProps> = {
  args: { state: { page: 2, pages: 5 }, onSend },
  examples: { First: { state: { page: 1, pages: 5 } }, Last: { state: { page: 5, pages: 5 } }, NextToLast: { state: { page: 4, pages: 5 } } },
  // spec/ui/pagination.md, "The page stays within the pages that exist"
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => expect(await press(canvasElement)).toEqual([[{ type: "back" }], [{ type: "forward" }]]),
    First: async ({ canvasElement }: { canvasElement: HTMLElement }) => expect(await press(canvasElement)).toEqual([[{ type: "forward" }]]),
    Last: async ({ canvasElement }: { canvasElement: HTMLElement }) => expect(await press(canvasElement)).toEqual([[{ type: "back" }]]),
    NextToLast: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      onSend.mockClear();
      const canvas = within(canvasElement);
      canvas.getByRole("button", { name: "Next page" }).focus();
      await userEvent.keyboard("{Enter}");
      await expect(onSend.mock.calls).toEqual([[{ type: "forward" }]]);
      await expect(document.activeElement).toBe(canvas.getByRole("button", { name: "Previous page" }));
    },
  },
};
