import type { Announcement } from "../../gen/ui__status.ts";

// spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"
export const politeness = { Assertive: "assertive", Polite: "polite", Silent: "off" } as const satisfies Record<Announcement, string>;

export const announcer = { Assertive: "alert", Polite: "status", Silent: undefined } as const satisfies Record<Announcement, string | undefined>;
