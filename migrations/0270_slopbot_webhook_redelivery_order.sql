-- spec/slopbot/webhookDelivery.md, "A failed delivery is redelivered at most three times, never once accepted, and at most 100 a run"
DELETE FROM slopbot_webhook_redeliveries;
DELETE FROM slopbot_webhook_redelivery_scan;
