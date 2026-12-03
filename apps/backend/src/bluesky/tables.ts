// spec/backend/blueskyReply.md, "A sign-in flow lives ten minutes and only the browser that started it finishes it"; spec/backend/blueskyReply.md, "A session lives at most fourteen days and ends at sign-out or a refused refresh"
export const writes = ["bluesky_flows", "bluesky_sessions"] as const;
