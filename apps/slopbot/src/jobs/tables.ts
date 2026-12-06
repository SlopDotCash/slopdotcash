// spec/slopbot/jobQueue.md, "A dead-lettered job stays visible and has no recovery route until the owner decides one"
export const dlqWrites = ["slopbot_dlq_jobs"] as const;
