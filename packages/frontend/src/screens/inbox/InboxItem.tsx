// spec/operations/notifications.md, "Only the current recipient reads or acknowledges, and only case notices ask for acknowledgment"; spec/operations/notifications.md, "The Inbox shows one delivery word and never the address, digest, provider reference or attempt count"; spec/slopbot/appeals.md, "Only a moderator other than the appellant decides an escalated appeal"; spec/backend/recruitingOptIn.md, "Introductions reach only opted-in open contributors through Slop Inbox with zero emails"; spec/frontend/presentation.md, "Each notice kind belongs to one of three Inbox categories"; spec/frontend/presentation.md, "Marking read takes only the unread notices the filter shows"; spec/frontend/presentation.md, "Rows fall into Today, Yesterday, This week and Earlier sections by the reader's calendar day, keeping the store's order"; spec/frontend/presentation.md, "A run of rows from one sender with one subject inside a section reads as one bundle"; spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"; spec/frontend/presentation.md, "Opening an unread row marks only that notice read and never acknowledges it"
import { type InboxNotice, type NotificationsPage, maxNotificationMark } from "@repo/operations/client";
import { Button, EmptyState, SegmentedControl, cn, focusRing } from "@repo/ui";
import { ArrowUpRight, Check, CheckCheck, ChevronRight, Inbox, MailWarning } from "lucide-react";
import { type MouseEvent, type ReactNode, useId, useState } from "react";
import { type DaySection, type InboxFilter, type InboxRow, type NoticeBundle, inboxSections, marksWholePage, noticeAge, readOnOpen, shownUnreadKeys } from "../../../gen/frontend__presentation.ts";
import { formatDateTime, formatNoticeAge } from "../../app/format.ts";
import { awaitsAcknowledgment } from "../../flows/account/inbox.vibe";
import { type NoticePresentation, caseRevision, emailDeliveryLabel, noticePresentation, reviewReminder } from "../../projections/notices.ts";

const minuteMs = 60_000;

export const inboxFilters: ReadonlyArray<{ value: InboxFilter; label: string; empty: string }> = [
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

const bundleOpenKey = (member: string) => `bundle:${member}`;

function rowOf(notice: InboxNotice, openedHere = false): InboxRow {
  const look = noticePresentation(notice);
  return {
    key: notice.eventKey,
    noticeKind: notice.kind,
    bundle: `${look.sender}|${look.title}`,
    unread: notice.readAt === null,
    openedHere,
    awaiting: awaitsAcknowledgment(notice),
    reviewReminder: reviewReminder(notice),
    atMinute: minuteOf(notice.sourceAt),
  };
}

function ageOf(at: string, readAtMs: number) {
  return formatNoticeAge(noticeAge(Math.floor(readAtMs / minuteMs), Math.floor(Date.parse(at) / minuteMs)), at, readAtMs);
}

function AcknowledgedMark({ notice }: { notice: InboxNotice }) {
  if (notice.kind !== "security_case" || !notice.acknowledgedAt) return null;
  return (
    <span role="img" aria-label="Acknowledged" title={`Acknowledged ${formatDateTime(notice.acknowledgedAt)}`} className="inline-flex text-muted-foreground">
      <Check aria-hidden className="size-3.5" />
    </span>
  );
}

function UnreadMark({ unread }: { unread: boolean }) {
  return unread ? <span role="img" aria-label="Unread" title="Unread" className="size-2 self-center rounded-full bg-info" /> : <span aria-hidden />;
}

function Age({ at, readAtMs }: { at: string; readAtMs: number }) {
  return (
    <time dateTime={at} title={formatDateTime(at)} className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
      {ageOf(at, readAtMs).short}
    </time>
  );
}

type Delivery = InboxNotice["emailDelivery"];

const troubledDelivery = { failed: "text-destructive", uncertain: "text-warn" } as const;

function worstDelivery(notices: ReadonlyArray<InboxNotice>): Delivery {
  const deliveries = notices.map((notice) => notice.emailDelivery);
  return deliveries.includes("failed") ? "failed" : deliveries.includes("uncertain") ? "uncertain" : undefined;
}

const deliveryWords = (delivery: Delivery) => (delivery === "failed" || delivery === "uncertain" ? `, ${emailDeliveryLabel(delivery)}` : "");

function DeliveryMark({ delivery }: { delivery: Delivery }) {
  if (delivery !== "failed" && delivery !== "uncertain") return null;
  const label = emailDeliveryLabel(delivery);
  return (
    <span role="img" aria-label={label} title={label} className={cn("inline-flex", troubledDelivery[delivery])}>
      <MailWarning aria-hidden className="size-3.5" />
    </span>
  );
}

type RowAction = { kind: "toggle"; opened: boolean; controls: string; onToggle: () => void } | { kind: "follow"; href: string; onFollow: (event: MouseEvent<HTMLAnchorElement>) => void };

type SummaryProps = {
  action: RowAction;
  described?: boolean;
  name: string;
  unread: boolean;
  sender: string | null;
  subject: ReactNode;
  preview: string | null;
  trailing: ReactNode;
};

function Summary({ action, described = true, name, unread, sender, subject, preview, trailing }: SummaryProps) {
  const previewId = useId();
  const opened = action.kind === "toggle" && action.opened;
  const className = cn(
    focusRing,
    "grid w-full min-w-0 flex-1 items-baseline gap-x-3 gap-y-0.5 rounded-md px-2 py-2.5 text-left text-sm hover:bg-accent/50",
    sender === null ? "grid-cols-[0.5rem_minmax(0,1fr)_auto]" : "grid-cols-[0.5rem_minmax(0,1fr)_auto] md:grid-cols-[0.5rem_10rem_minmax(0,1fr)_auto]",
    opened && "bg-accent/30",
  );
  const content = (
    <>
      <span className="sr-only">{name}</span>
      <span aria-hidden className="contents">
      <UnreadMark unread={unread} />
      {sender === null ? null : <span className={cn("truncate", unread ? "font-semibold text-foreground" : "text-muted-foreground")}>{sender}</span>}
      <span className={cn("truncate", sender === null ? "col-start-2 row-start-1" : "col-span-2 col-start-2 row-start-2 md:col-span-1 md:col-start-3 md:row-start-1")}>
        <span className={unread ? "font-semibold text-foreground" : "text-foreground"}>{subject}</span>
        {preview ? <span id={previewId} className="text-muted-foreground"> · {preview}</span> : null}
      </span>
      <span className={cn("row-start-1 inline-flex items-center gap-1.5", sender === null ? "col-start-3" : "col-start-3 md:col-start-4")}>{trailing}</span>
      </span>
    </>
  );
  const describedBy = preview && described ? previewId : undefined;
  return action.kind === "toggle" ? (
    <button type="button" aria-describedby={describedBy} aria-expanded={action.opened} aria-controls={action.controls} onClick={action.onToggle} className={className}>
      {content}
    </button>
  ) : (
    <a href={action.href} aria-describedby={describedBy} onClick={action.onFollow} className={className}>
      {content}
    </a>
  );
}

const plainClick = (event: MouseEvent<HTMLAnchorElement>) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export type InboxItemProps = {
  notice: InboxNotice;
  readAtMs: number;
  opened: boolean;
  inBundle?: boolean;
  position?: string;
  busy?: boolean;
  onToggle: () => void;
  onOpen: (eventKeys: ReadonlyArray<string>) => void;
  onFollow: (eventKeys: ReadonlyArray<string>, href: string) => void;
  onAcknowledge: (notice: InboxNotice) => void;
};

export function InboxItem({ notice, readAtMs, opened, inBundle = false, position, busy = false, onToggle, onOpen, onFollow, onAcknowledge }: InboxItemProps) {
  const id = useId();
  const look = noticePresentation(notice);
  const label = labelOf(look);
  const unread = notice.readAt === null;
  const detail = notice.detail && notice.detail !== look.title ? notice.detail : null;
  const age = ageOf(notice.sourceAt, readAtMs).long;
  const delivery = notice.emailDelivery;
  const action: RowAction =
    detail === null
      ? {
          kind: "follow",
          href: notice.actionPath,
          onFollow: (event) => {
            const keys = readOnOpen(rowOf(notice));
            if (keys.length === 0) return;
            if (!plainClick(event)) return onOpen(keys);
            event.preventDefault();
            onFollow(keys, notice.actionPath);
          },
        }
      : {
          kind: "toggle",
          opened,
          controls: id,
          onToggle: () => {
            const keys = opened ? [] : readOnOpen(rowOf(notice));
            if (keys.length > 0) onOpen(keys);
            onToggle();
          },
        };
  const lead = detail ?? formatDateTime(notice.sourceAt);
  const acknowledged = notice.kind === "security_case" && notice.acknowledgedAt ? ", acknowledged" : "";
  const revision = caseRevision(notice);
  const which = `${inBundle ? `, ${lead}` : ""}${position === undefined ? "" : `, ${position}`}${revision === null ? "" : `, revision ${revision}`}`;
  const name = `${unread ? "Unread, " : ""}${label}${action.kind === "follow" ? `: ${look.action}` : ""}${which}${deliveryWords(delivery)}${acknowledged}, ${age}`;
  return (
    <li className="border-b border-border last:border-0">
      <div className="flex items-center gap-2">
        <Summary
          action={action}
          name={name}
          unread={unread}
          sender={inBundle ? null : look.sender}
          subject={inBundle ? lead : look.title}
          preview={inBundle ? null : detail}
          trailing={
            <>
              <DeliveryMark delivery={delivery} />
              <AcknowledgedMark notice={notice} />
              {action.kind === "follow" ? <ArrowUpRight aria-hidden className="size-3.5 text-muted-foreground" /> : null}
              <Age at={notice.sourceAt} readAtMs={readAtMs} />
            </>
          }
        />
        {awaitsAcknowledgment(notice) ? (
          <Button size="sm" variant="outline" className="shrink-0" disabled={busy} aria-label={`Acknowledge: ${label}${revision === null ? "" : `, revision ${revision}`}`} onClick={() => onAcknowledge(notice)}>
            Acknowledge
          </Button>
        ) : null}
      </div>
      {action.kind === "toggle" && opened ? (
        <div id={id} className="flex flex-col gap-3 px-2 pt-2 pb-4 pl-7 text-sm">
          <p className="wrap-anywhere whitespace-pre-line text-foreground">{detail}</p>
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

type RowHandlers = Pick<InboxItemProps, "readAtMs" | "busy" | "onOpen" | "onFollow" | "onAcknowledge"> & {
  opened: ReadonlySet<string>;
  onToggle: (opening: ReadonlyArray<string>, closing: ReadonlyArray<string>) => void;
};

type BundleProps = RowHandlers & { bundle: NoticeBundle; notices: ReadonlyArray<InboxNotice>; onMark: (eventKeys: ReadonlyArray<string>) => void };

function Bundle({ bundle, notices, opened, readAtMs, busy = false, onToggle, onOpen, onFollow, onMark, onAcknowledge }: BundleProps) {
  const id = useId();
  const [newest] = notices;
  if (newest === undefined) return null;
  const memberKeys = notices.map((notice) => notice.eventKey);
  const openKeys = memberKeys.map(bundleOpenKey);
  const shown = [...memberKeys, ...openKeys].some((key) => opened.has(key));
  const look = noticePresentation(newest);
  const count = notices.length;
  const unread = notices.filter((notice) => notice.readAt === null).map((notice) => notice.eventKey);
  const label = `${labelOf(look)} (${count})`;
  const name = `${bundle.unread > 0 ? `${bundle.unread} unread, ` : ""}${labelOf(look)}, ${count} notices${deliveryWords(worstDelivery(notices))}, ${ageOf(newest.sourceAt, readAtMs).long}`;
  return (
    <li className="border-b border-border last:border-0">
      <Summary
        action={{ kind: "toggle", opened: shown, controls: id, onToggle: () => (shown ? onToggle([], [...openKeys, ...memberKeys]) : onToggle(openKeys, [])) }}
        described={false}
        name={name}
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
            <DeliveryMark delivery={worstDelivery(notices)} />
            <Age at={newest.sourceAt} readAtMs={readAtMs} />
            <ChevronRight aria-hidden className={cn("size-4 text-muted-foreground motion-safe:transition-transform", shown && "rotate-90")} />
          </>
        }
      />
      {shown ? (
        <div id={id} className="flex flex-col gap-1 pb-2 pl-5">
          {unread.length > 0 ? (
            <Button size="sm" variant="ghost" className="self-end" disabled={busy} aria-label={`Mark these read: ${label}`} onClick={() => onMark(unread.slice(0, maxNotificationMark))}>
              <CheckCheck aria-hidden /> Mark these read
            </Button>
          ) : null}
          <ol aria-label={label}>
            {notices.map((notice, index) => (
              <InboxItem
                key={notice.eventKey}
                notice={notice}
                readAtMs={readAtMs}
                opened={opened.has(notice.eventKey)}
                inBundle
                position={`${String(index + 1)} of ${String(count)}`}
                busy={busy}
                onToggle={() => (opened.has(notice.eventKey) ? onToggle(openKeys, [notice.eventKey]) : onToggle([notice.eventKey], []))}
                onOpen={onOpen}
                onFollow={onFollow}
                onAcknowledge={onAcknowledge}
              />
            ))}
          </ol>
        </div>
      ) : null}
    </li>
  );
}

export type NoticesProps = Pick<InboxItemProps, "readAtMs" | "busy" | "onOpen" | "onFollow" | "onAcknowledge"> & {
  page: NotificationsPage;
  filter: InboxFilter;
  onFilter: (filter: InboxFilter) => void;
  onMark: (eventKeys: ReadonlyArray<string>) => void;
};

function emptyText(filter: InboxFilter, unread: number): string {
  if (filter === "UnreadNotices" && unread > 0) return `No unread notices on this page. ${unread} unread ${unread === 1 ? "is" : "are"} on other pages.`;
  return inboxFilters.find((each) => each.value === filter)?.empty ?? "";
}

export function Notices({ page, filter, readAtMs, busy = false, onFilter, onOpen, onFollow, onMark, onAcknowledge }: NoticesProps) {
  const [openedHere, setOpenedHere] = useState<ReadonlySet<string>>(() => new Set());
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  if (page.notifications.length === 0) return <EmptyState title="No notices yet" icon={<Inbox className="size-5" />} />;
  const byKey = new Map(page.notifications.map((notice) => [notice.eventKey, notice]));
  const rows = page.notifications.map((notice) => rowOf(notice, openedHere.has(notice.eventKey)));
  const sections = inboxSections(rows, filter, localMinuteOf(readAtMs));
  const read = (keys: ReadonlyArray<string>) => setOpenedHere(new Set([...openedHere, ...keys]));
  const open = (keys: ReadonlyArray<string>) => {
    read(keys);
    onOpen(keys);
  };
  const follow = (keys: ReadonlyArray<string>, href: string) => {
    read(keys);
    onFollow(keys, href);
  };
  const toggle = (opening: ReadonlyArray<string>, closing: ReadonlyArray<string>) => {
    const next = new Set(opened);
    for (const key of closing) next.delete(key);
    for (const key of opening) next.add(key);
    setOpened(next);
  };
  const marking = shownUnreadKeys(rows, filter).slice(0, maxNotificationMark);
  const handlers: RowHandlers = { opened, readAtMs, busy, onToggle: toggle, onOpen: open, onFollow: follow, onAcknowledge };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          aria-label="Show notices"
          className="w-full md:w-auto [&>*]:flex-auto [&>*]:whitespace-nowrap [&>*]:px-2 md:[&>*]:px-3"
          options={inboxFilters.map(({ value, label }) => ({ value, label }))}
          value={filter}
          onValueChange={(next) => {
            onFilter(inboxFilters.find((each) => each.value === next)?.value ?? "AllNotices");
            setOpenedHere(new Set());
          }}
        />
        {marking.length > 0 ? (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onMark(marking)}>
            <CheckCheck aria-hidden /> {marksWholePage(filter) ? "Mark page read" : "Mark these read"}
          </Button>
        ) : null}
      </div>
      {sections.length === 0 ? <EmptyState title={emptyText(filter, page.unread)} icon={<Inbox className="size-5" />} /> : null}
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
                  <InboxItem
                    key={only.eventKey}
                    notice={only}
                    readAtMs={readAtMs}
                    opened={opened.has(only.eventKey)}
                    busy={busy}
                    onToggle={() => (opened.has(only.eventKey) ? toggle([], [only.eventKey]) : toggle([only.eventKey], []))}
                    onOpen={open}
                    onFollow={follow}
                    onAcknowledge={onAcknowledge}
                  />
                ) : (
                  <Bundle key={bundle.eventKeys.at(-1)} bundle={bundle} notices={notices} onMark={onMark} {...handlers} />
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
