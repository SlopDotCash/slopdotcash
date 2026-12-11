import { expect, fn, screen, userEvent } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { notices, noticesReadAtMs } from "./fixtures.ts";
import type { InboxItemProps } from "./InboxItem.tsx";

const onOpen = fn();
const onFollow = fn();
const onToggle = fn();
const onAcknowledge = fn();

export const meta: ComponentMeta<InboxItemProps> = {
  args: { notice: notices.caseNotice, readAtMs: noticesReadAtMs, opened: false, onToggle, onOpen, onFollow, onAcknowledge },
  examples: {
    Opened: { opened: true },
    Read: { notice: notices.payment },
    Appeal: { notice: notices.appeal },
    Acknowledged: { notice: notices.acknowledged },
  },
  decorator: (story) => <ol>{story()}</ol>,
  play: {
    // spec/operations/notifications.md, "Only the current recipient reads or acknowledges, and only case notices ask for acknowledgment"; spec/frontend/presentation.md, "Opening an unread row marks only that notice read and never acknowledges it"
    Default: async () => {
      onAcknowledge.mockClear();
      onOpen.mockClear();
      onToggle.mockClear();
      await userEvent.click(screen.getByRole("button", { name: /^Acknowledge:/u }));
      await expect(onAcknowledge).toHaveBeenCalledWith(notices.caseNotice);
      await userEvent.click(screen.getByRole("button", { expanded: false }));
      await expect(onOpen).toHaveBeenCalledWith([notices.caseNotice.eventKey]);
      await expect(onToggle).toHaveBeenCalledTimes(1);
      await expect(onAcknowledge).toHaveBeenCalledTimes(1);
      await expect(screen.getByRole("button", { expanded: false }).getAttribute("aria-label")).not.toContain(notices.caseNotice.detail);
    },
    // spec/frontend/presentation.md, "Opening an unread row marks only that notice read and never acknowledges it"
    Opened: async () => {
      onOpen.mockClear();
      await userEvent.click(screen.getByRole("button", { expanded: true }));
      await expect(onOpen).not.toHaveBeenCalled();
      await expect(screen.getByRole("link", { name: /Open security cases$/u })).toBeTruthy();
    },
    // spec/frontend/presentation.md, "Opening an unread row marks only that notice read and never acknowledges it"
    Read: async () => {
      onOpen.mockClear();
      onFollow.mockClear();
      await expect(screen.queryByRole("img", { name: "Unread" })).toBeNull();
      await expect(screen.getByRole("img", { name: "Email: failed" })).toBeTruthy();
      await expect(screen.getByRole("link", { name: /Payment paid: Open payouts/u }).getAttribute("href")).toBe(notices.payment.actionPath);
    },
    // spec/operations/notifications.md, "Only the current recipient reads or acknowledges, and only case notices ask for acknowledgment"
    Appeal: async () => {
      onOpen.mockClear();
      await expect(screen.queryByRole("button", { name: /^Acknowledge:/u })).toBeNull();
      await userEvent.click(screen.getByRole("button", { expanded: false }));
      await expect(onOpen).toHaveBeenCalledWith([notices.appeal.eventKey]);
    },
  },
};
