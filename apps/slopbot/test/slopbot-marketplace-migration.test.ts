// spec/slopbot/marketplace.md, "Story: Track GitHub Marketplace plans and purchase webhooks in GitHub's order"
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { migrationsDir } from "@repo/platform/testing/paths";
import { expect, it } from "vitest";

it("Backfills the scheduled date for a pending change stored before pending_effective_at existed (spec/slopbot/marketplace.md, \"Story: Track GitHub Marketplace plans and purchase webhooks in GitHub's order\")", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(readFileSync(join(migrationsDir, "0234_slopbot_marketplace.sql"), "utf8"));
    const scheduled = Date.parse("2027-02-01T00:00:00.000Z");
    const active = Date.parse("2027-01-04T00:00:00.000Z");
    const cancelledBeforeSchedule = Date.parse("2027-01-15T00:00:00.000Z");
    const upgradedBeforeSchedule = Date.parse("2027-01-20T00:00:00.000Z");
    const add = db.prepare(
      "INSERT INTO slopbot_marketplace_accounts (account_id, account_login, account_type, plan_tier, pending_plan_tier, effective_at, created_at, updated_at) VALUES (?, ?, 'Organization', ?, ?, ?, '2027-01-04T00:00:00.000Z', '2027-01-04T00:00:00.000Z')",
    );
    add.run(1, "pending-org", "paid_org", "free", scheduled);
    add.run(2, "settled-org", "paid_org", "none", active);
    add.run(3, "pending-org-without-deliveries", "free", "paid_org", scheduled);
    const delivered = db.prepare(
      "INSERT INTO slopbot_marketplace_deliveries (delivery_id, account_id, action, effective_at, processed_at) VALUES (?, ?, ?, ?, '2027-01-04T00:00:00.000Z')",
    );
    delivered.run("mp-purchased", 1, "purchased", active);
    delivered.run("mp-pending", 1, "pending_change", scheduled);

    db.exec(readFileSync(join(migrationsDir, "0275_slopbot_marketplace_pending_effective_at.sql"), "utf8"));

    const rows = db
      .prepare("SELECT account_id, effective_at, pending_effective_at FROM slopbot_marketplace_accounts ORDER BY account_id")
      .all();
    expect(rows).toEqual([
      { account_id: 1, effective_at: active, pending_effective_at: scheduled },
      { account_id: 2, effective_at: active, pending_effective_at: 0 },
      { account_id: 3, effective_at: 0, pending_effective_at: scheduled },
    ]);

    const cancel = db
      .prepare(
        "UPDATE slopbot_marketplace_accounts SET pending_plan_tier = 'none', pending_effective_at = 0 WHERE account_id = 1 AND cancelled_at IS NULL AND effective_at <= ? AND pending_plan_tier = 'free'",
      )
      .run(cancelledBeforeSchedule);
    expect(cancel.changes).toBe(1);
    const upgrade = db
      .prepare(
        "UPDATE slopbot_marketplace_accounts SET plan_tier = 'paid_org', pending_plan_tier = 'none', pending_effective_at = 0, effective_at = ? WHERE account_id = 3 AND effective_at < ?",
      )
      .run(upgradedBeforeSchedule, upgradedBeforeSchedule);
    expect(upgrade.changes).toBe(1);
  } finally {
    db.close();
  }
});
