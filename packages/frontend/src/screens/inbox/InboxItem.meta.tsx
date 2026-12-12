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
    Revision: { notice: notices.revision },
    Opened: { notice: notices.revision, opened: true },
    Read: { notice: notices.payment },
    Appeal: { notice: notices.appeal },
    Acknowledged: { notice: notices.acknowledged },
  },
  decorator: (story) => <ol>{story()}</ol>,
  play: {
    // spec/operations/notifications.md, "Only the current recipient reads or acknowledges, and only case notices ask for acknowledgment"; spec/frontend/presentation.md, "Opening an unread row marks only that notice read and never acknowledges it"
    Default: async () => {
      onAcknowledge.mockClear();
      onFollow.mockClear();
      await userEvent.click(screen.getByRole("button", { name: /^Acknowledge:/u }));
      await expect(onAcknowledge).toHaveBeenCalledWith(notices.caseNotice);
      await userEvent.click(screen.getByRole("link", { name: /^Unread, .*Open security cases, /u }));
      await expect(onFollow).toHaveBeenCalledWith([notices.caseNotice.eventKey], notices.caseNotice.actionPath);
      await expect(onAcknowledge).toHaveBeenCalledTimes(1);
      await expect(screen.queryByRole("img", { name: "Acknowledged" })).toBeNull();
    },
    // spec/frontend/presentation.md, "Opening an unread row marks only that notice read and never acknowledges it"
    Revision: async () => {
      onOpen.mockClear();
      onToggle.mockClear();
      const row = screen.getByRole("button", { expanded: false });
      await expect(row.getAttribute("aria-label")).not.toContain(notices.revision.detail);
      await userEvent.click(row);
      await expect(onOpen).toHaveBeenCalledWith([notices.revision.eventKey]);
      await expect(onToggle).toHaveBeenCalledTimes(1);
    },
    // spec/frontend/presentation.md, "Opening an unread row marks only that notice read and never acknowledges it"
    Opened: async () => {
      onOpen.mockClear();
      await userEvent.click(screen.getByRole("button", { expanded: true }));
      await expect(onOpen).not.toHaveBeenCalled();
      await expect(screen.getByRole("link", { name: /Settings changed: Open project$/u })).toBeTruthy();
    },
    // spec/operations/notifications.md, "The Inbox shows one delivery word and never the address, digest, provider reference or attempt count"
    Read: async () => {
      await expect(screen.queryByRole("img", { name: "Unread" })).toBeNull();
      await expect(screen.getByRole("img", { name: "Email: failed" })).toBeTruthy();
      await expect(screen.getByRole("link", { name: /Payment paid: Open payouts/u }).getAttribute("href")).toBe(notices.payment.actionPath);
    },
    // spec/operations/notifications.md, "Only the current recipient reads or acknowledges, and only case notices ask for acknowledgment"
    Appeal: async () => {
      onFollow.mockClear();
      await expect(screen.queryByRole("button", { name: /^Acknowledge:/u })).toBeNull();
      await userEvent.click(screen.getByRole("link", { name: /Open appeal on GitHub, /u }));
      await expect(onFollow).toHaveBeenCalledWith([notices.appeal.eventKey], notices.appeal.actionPath);
    },
    // spec/operations/notifications.md, "Only the current recipient reads or acknowledges, and only case notices ask for acknowledgment"
    Acknowledged: async () => {
      await expect(screen.getByRole("img", { name: "Acknowledged" })).toBeTruthy();
      await expect(screen.getByRole("link", { name: /, acknowledged, /u })).toBeTruthy();
      await expect(screen.queryByRole("button", { name: /^Acknowledge:/u })).toBeNull();
    },
  },
};
