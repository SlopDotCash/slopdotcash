// spec/operations/notifications.md, "Only the current recipient reads or acknowledges, and only case notices ask for acknowledgment"; spec/operations/notifications.md, "The Inbox shows one delivery word and never the address, digest, provider reference or attempt count"; spec/slopbot/appeals.md, "Only a moderator other than the appellant decides an escalated appeal"; spec/backend/recruitingOptIn.md, "Introductions reach only opted-in open contributors through Slop Inbox with zero emails"; spec/frontend/presentation.md, "Each notice kind belongs to one of three Inbox categories"; spec/frontend/presentation.md, "Rows fall into Today, Yesterday, This week and Earlier sections by the reader's calendar day, keeping the store's order"; spec/frontend/presentation.md, "A run of rows from one sender with one subject inside a section reads as one bundle"; spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"; spec/frontend/presentation.md, "Opening an unread row marks only that notice read and never acknowledges it"
import type { InboxNotice, NotificationsPage } from "@repo/operations/client";
import { Button, EmptyState, SegmentedControl, cn, focusRing } from "@repo/ui";
import { ArrowUpRight, CheckCheck, ChevronRight, Inbox, MailWarning } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { type DaySection, type InboxFilter, type InboxRow, type NoticeBundle, inboxSections, noticeAge, readOnOpen } from "../../../gen/frontend__presentation.ts";
import { formatDateTime, formatNoticeAge } from "../../app/format.ts";
import { awaitsAcknowledgment, unreadKeys } from "../../flows/account/inbox.vibe";
import { type NoticePresentation, emailDeliveryLabel, noticePresentation } from "../../projections/notices.ts";

const minuteMs = 60_000;

const filters: ReadonlyArray<{ value: InboxFilter; label: string; empty: string }> = [
  { value: "AllNotices", label: "All", empty: "Nothing on this page" },
  { value: "UnreadNotices", label: "Unread", empty: "You're all caught up" },
  { value: "MoneyNotices", label: "Money", empty: "No money notices on this page" },
  { value: "ProjectNotices", label: "Projects", empty: "No project notices on this page" },
  { value: "ReviewNotices", label: "Reviews", empty: "No reviews on this page" },
];

const sectionNames: Readonly<Record<DaySection, string>> = {
  NoticedToday: "Today",
  NoticedYesterday: "Yesterday",
  NoticedThisWeek: "This week",
  NoticedEarlier: "Earlier",
};

const localMinuteOf = (ms: number) => Math.floor((ms - new Date(ms).getTimezoneOffset() * minuteMs) / minuteMs);

const minuteOf = (iso: string) => localMinuteOf(Date.parse(iso));

const labelOf = (look: NoticePresentation) => `${look.sender}: ${look.title}`;

function rowOf(notice: InboxNotice, openedHere = false): InboxRow {
  const look = noticePresentation(notice);
  return { key: notice.eventKey, noticeKind: notice.kind, bundle: `${look.sender}|${look.title}`, unread: notice.readAt === null, openedHere, awaiting: awaitsAcknowledgment(notice), atMinute: minuteOf(notice.sourceAt) };
}

function UnreadMark({ unread }: { unread: boolean }) {
  return unread ? <span role="img" aria-label="Unread" title="Unread" className="size-2 self-center rounded-full bg-info" /> : <span aria-hidden />;
}

function Age({ at, readAtMs }: { at: string; readAtMs: number }) {
  const age = formatNoticeAge(noticeAge(Math.floor(readAtMs / minuteMs), Math.floor(Date.parse(at) / minuteMs)), at, readAtMs);
  return (
    <time dateTime={at} title={formatDateTime(at)} className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
      <span aria-hidden>{age.short}</span>
      <span className="sr-only">{age.long}</span>
    </time>
  );
}

const troubledDelivery = { failed: "text-destructive", uncertain: "text-warn" } as const;

function DeliveryMark({ delivery }: { delivery: InboxNotice["emailDelivery"] }) {
  if (delivery !== "failed" && delivery !== "uncertain") return null;
  const label = emailDeliveryLabel(delivery);
  return (
    <span role="img" aria-label={label} title={label} className={cn("inline-flex", troubledDelivery[delivery])}>
      <MailWarning aria-hidden className="size-3.5" />
    </span>
  );
}

type SummaryProps = {
  opened: boolean;
  controls: string;
  unread: boolean;
  sender: string;
  subject: ReactNode;
  preview: string | null;
  trailing: ReactNode;
  onToggle: () => void;
};

function Summary({ opened, controls, unread, sender, subject, preview, trailing, onToggle }: SummaryProps) {
  return (
    <button
      type="button"
      aria-expanded={opened}
      aria-controls={controls}
      onClick={onToggle}
      className={cn(
        focusRing,
        "grid w-full min-w-0 flex-1 grid-cols-[0.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 rounded-md px-2 py-2.5 text-left text-sm hover:bg-accent/50 md:grid-cols-[0.5rem_10rem_minmax(0,1fr)_auto]",
        opened && "bg-accent/30",
      )}
    >
      <UnreadMark unread={unread} />
      <span className={cn("truncate", unread ? "font-semibold text-foreground" : "text-muted-foreground")}>{sender}</span>
      <span className="col-span-2 col-start-2 row-start-2 truncate md:col-span-1 md:col-start-3 md:row-start-1">
        <span className={unread ? "font-semibold text-foreground" : "text-foreground"}>{subject}</span>
        {preview ? <span className="text-muted-foreground"> · {preview}</span> : null}
      </span>
      <span className="col-start-3 row-start-1 inline-flex items-center gap-1.5 md:col-start-4">{trailing}</span>
    </button>
  );
}

export type InboxItemProps = {
  notice: InboxNotice;
  readAtMs: number;
  busy?: boolean;
  onOpen: (eventKeys: ReadonlyArray<string>) => void;
  onAcknowledge: (notice: InboxNotice) => void;
};

export function InboxItem({ notice, readAtMs, busy = false, onOpen, onAcknowledge }: InboxItemProps) {
  const [opened, setOpened] = useState(false);
  const id = useId();
  const look = noticePresentation(notice);
  const label = labelOf(look);
  const toggle = () => {
    if (!opened) {
      const keys = readOnOpen(rowOf(notice));
      if (keys.length > 0) onOpen(keys);
    }
    setOpened(!opened);
  };
  const delivery = notice.emailDelivery;
  return (
    <li className="border-b border-border last:border-0">
      <div className="flex items-center gap-2">
        <Summary
          opened={opened}
          controls={id}
          unread={notice.readAt === null}
          sender={look.sender}
          subject={look.title}
          preview={notice.detail && notice.detail !== look.title ? notice.detail : null}
          trailing={
            <>
              <DeliveryMark delivery={delivery} />
              <Age at={notice.sourceAt} readAtMs={readAtMs} />
            </>
          }
          onToggle={toggle}
        />
        {awaitsAcknowledgment(notice) ? (
          <Button size="sm" variant="outline" className="shrink-0" disabled={busy} aria-label={`Acknowledge: ${label}`} onClick={() => onAcknowledge(notice)}>
            Acknowledge
          </Button>
        ) : null}
      </div>
      {opened ? (
        <div id={id} className="flex flex-col gap-3 px-2 pt-2 pb-4 pl-7 text-sm">
          {notice.detail ? <p className="wrap-anywhere whitespace-pre-line text-foreground">{notice.detail}</p> : null}
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <time dateTime={notice.sourceAt}>{formatDateTime(notice.sourceAt)}</time>
            {delivery ? <span>{emailDeliveryLabel(delivery)}</span> : null}
            {notice.kind === "security_case" && notice.acknowledgedAt ? <span>Acknowledged {formatDateTime(notice.acknowledgedAt)}</span> : null}
          </p>
          <Button asChild size="sm" variant="outline" className="self-start">
            <a href={notice.actionPath} aria-label={`${label}: ${look.action}`}>
              {look.action}
              <ArrowUpRight aria-hidden />
            </a>
          </Button>
        </div>
      ) : null}
    </li>
  );
}

type BundleProps = Omit<InboxItemProps, "notice"> & { bundle: NoticeBundle; notices: ReadonlyArray<InboxNotice>; onMark: (eventKeys: ReadonlyArray<string>) => void };

function Bundle({ bundle, notices, readAtMs, busy = false, onOpen, onMark, onAcknowledge }: BundleProps) {
  const [opened, setOpened] = useState(false);
  const id = useId();
  const [newest] = notices;
  if (newest === undefined) return null;
  const look = noticePresentation(newest);
  const count = notices.length;
  const unread = notices.filter((notice) => notice.readAt === null).map((notice) => notice.eventKey);
  return (
    <li className="border-b border-border last:border-0">
      <Summary
        opened={opened}
        controls={id}
        unread={bundle.unread > 0}
        sender={look.sender}
        subject={
          <>
            {look.title} <span className="font-medium text-muted-foreground tabular-nums">({count})</span>
          </>
        }
        preview={bundle.unread > 0 ? `${bundle.unread} unread` : `${count} notices`}
        trailing={
          <>
            <Age at={newest.sourceAt} readAtMs={readAtMs} />
            <ChevronRight aria-hidden className={cn("size-4 text-muted-foreground motion-safe:transition-transform", opened && "rotate-90")} />
          </>
        }
        onToggle={() => setOpened(!opened)}
      />
      {opened ? (
        <div id={id} className="flex flex-col gap-1 pb-2 pl-5">
          {unread.length > 0 ? (
            <Button size="sm" variant="ghost" className="self-end" disabled={busy} onClick={() => onMark(unread)}>
              <CheckCheck aria-hidden /> Mark these read
            </Button>
          ) : null}
          <ol aria-label={`${labelOf(look)} (${count})`}>
            {notices.map((notice) => (
              <InboxItem key={notice.eventKey} notice={notice} readAtMs={readAtMs} busy={busy} onOpen={onOpen} onAcknowledge={onAcknowledge} />
            ))}
          </ol>
        </div>
      ) : null}
    </li>
  );
}

export type NoticesProps = Omit<InboxItemProps, "notice"> & {
  page: NotificationsPage;
  onMark: (eventKeys: ReadonlyArray<string>) => void;
};

export function Notices({ page, readAtMs, busy = false, onOpen, onMark, onAcknowledge }: NoticesProps) {
  const [filter, setFilter] = useState<InboxFilter>("AllNotices");
  const [openedHere, setOpenedHere] = useState<ReadonlySet<string>>(() => new Set());
  if (page.notifications.length === 0) return <EmptyState title="No notices yet" icon={<Inbox className="size-5" />} />;
  const byKey = new Map(page.notifications.map((notice) => [notice.eventKey, notice]));
  const sections = inboxSections(page.notifications.map((notice) => rowOf(notice, openedHere.has(notice.eventKey))), filter, localMinuteOf(readAtMs));
  const open = (keys: ReadonlyArray<string>) => {
    setOpenedHere(new Set([...openedHere, ...keys]));
    onOpen(keys);
  };
  const pageUnread = unreadKeys(page);
  const chosen = filters.find((each) => each.value === filter) ?? filters[0];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          aria-label="Show notices"
          className="w-full flex-nowrap md:w-auto [&>*]:flex-auto [&>*]:whitespace-nowrap [&>*]:px-2 md:[&>*]:px-3"
          options={filters.map(({ value, label }) => ({ value, label }))}
          value={filter}
          onValueChange={(next) => {
            setFilter(filters.find((each) => each.value === next)?.value ?? "AllNotices");
            setOpenedHere(new Set());
          }}
        />
        {pageUnread.length > 0 ? (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onMark(pageUnread)}>
            <CheckCheck aria-hidden /> Mark page read
          </Button>
        ) : null}
      </div>
      {sections.length === 0 ? <EmptyState title={chosen?.empty ?? ""} icon={<Inbox className="size-5" />} /> : null}
      {sections.map((section) => {
        const heading = `inbox-${section.day}`;
        return (
          <section key={section.day} aria-labelledby={heading} className="flex flex-col">
            <h2 id={heading} className="px-2 pb-1 text-xs font-semibold tracking-caps text-muted-foreground uppercase">
              {sectionNames[section.day]}
            </h2>
            <ol aria-label={`Notifications: ${sectionNames[section.day]}`} className="border-t border-border">
              {section.bundles.map((bundle) => {
                const notices = bundle.eventKeys.flatMap((key) => byKey.get(key) ?? []);
                const [only] = notices;
                return notices.length === 1 && only !== undefined ? (
                  <InboxItem key={only.eventKey} notice={only} readAtMs={readAtMs} busy={busy} onOpen={open} onAcknowledge={onAcknowledge} />
                ) : (
                  <Bundle key={bundle.eventKeys[0]} bundle={bundle} notices={notices} readAtMs={readAtMs} busy={busy} onOpen={open} onMark={onMark} onAcknowledge={onAcknowledge} />
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
