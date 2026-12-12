// spec/slopbot/jobQueue.md, "A dead-lettered job stays visible and the operator replays it from the dead-letter queue"
export const dlqWrites = ["slopbot_dlq_jobs"] as const;
