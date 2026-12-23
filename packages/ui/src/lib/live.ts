import type { Announcement } from "../../gen/ui__status.ts";

// spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"
export const politeness = { Assertive: "assertive", Polite: "polite", Silent: "off" } as const satisfies Record<Announcement, string>;

export const announcer = { Assertive: "alert", Polite: "status", Silent: undefined } as const satisfies Record<Announcement, string | undefined>;

const recordedAnnouncement = (announcement: string): string => announcement.trim().toLowerCase().replace(/[ _-]/gu, "");
const announcementsByRecordedName: Readonly<Record<string, Announcement>> = {
  assertive: "Assertive",
  polite: "Polite",
  silent: "Silent",
};

/** @throws {never} */
export function politenessFor(announcement: string): string | undefined {
  const recorded = announcementsByRecordedName[recordedAnnouncement(announcement)];
  return recorded === undefined ? undefined : politeness[recorded];
}

/** @throws {never} */
export function announcerFor(announcement: string): string | undefined {
  const recorded = announcementsByRecordedName[recordedAnnouncement(announcement)];
  return recorded === undefined ? undefined : announcer[recorded];
}
