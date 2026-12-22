// spec/slopbot/webhookDelivery.md, "An ordinary pending receipt does not claim exclusive execution"; spec/slopbot/webhookDelivery.md, "A failed delivery is redelivered at most three times, never once accepted, and at most 100 a run"

export const ingressWrites = ["slopbot_deliveries", "slopbot_value_requests", "slopbot_value_merged_pulls", "slopbot_webhook_redelivery_scan", "slopbot_webhook_redeliveries", "slopbot_webhook_redelivery_pending"] as const;
