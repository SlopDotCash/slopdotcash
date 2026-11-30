// spec/slopbot/eventLog.md, "A verified delivery for a public repository is recorded once, whatever its registration, and a failed record never changes the webhook's answer"

export const eventLogWrites = ["github_event_log"] as const;
