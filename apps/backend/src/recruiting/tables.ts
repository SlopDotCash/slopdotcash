// spec/backend/recruitingOptIn.md, "Recruiting opt-in starts off by default and never exposes a member's email"; spec/backend/recruitingOptIn.md, "Introductions reach only opted-in open contributors through Slop Inbox with zero emails"
export const writes = ["recruiting_opt_in", "recruiting_opt_in_events", "recruiting_introductions"] as const;
