// spec/slopbot/marketplace.md, "Story: Track GitHub Marketplace plans and purchase webhooks in GitHub's order"
import { Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { database, migrate, startWorker } from "@repo/platform/testing";
import { migrationsDir } from "@repo/platform/testing/paths";
import { expect, it } from "vitest";
import { parsePurchase } from "../src/marketplace/payload.vibe";
import { deliverPurchase } from "../src/marketplace/store.vibe";

it("Preserves ordering across a pending change migration (spec/slopbot/marketplace.md, \"Story: Track GitHub Marketplace plans and purchase webhooks in GitHub's order\")", async () => {
  const mf = startWorker({ d1: { SLOPBOT_DB: "marketplace-migration" } });
  try {
    const before = await migrate(mf, "SLOPBOT_DB", migrationsDir, (file) => file < "0274");
    expect(before.filter((entry) => entry.error !== undefined)).toEqual([]);
    const db = await database(mf, "SLOPBOT_DB");
    const active = Date.parse("2027-01-04T00:00:00Z") / 1000;
    const scheduled = Date.parse("2027-02-01T00:00:00Z") / 1000;
    const add = db.prepare(
      "INSERT INTO slopbot_marketplace_accounts (account_id, account_login, account_type, plan_tier, pending_plan_tier, effective_at, created_at, updated_at) VALUES (?, ?, 'Organization', ?, ?, ?, '2027-01-04T00:00:00Z', '2027-01-04T00:00:00Z')",
    );
    const purchase = db.prepare(
      "INSERT INTO slopbot_marketplace_deliveries (delivery_id, account_id, action, effective_at, processed_at) VALUES (?, ?, 'purchased', ?, '2027-01-04T00:00:00Z')",
    );
    await db.batch([
      add.bind(1, "org-1", "paid_org", "free", scheduled),
      add.bind(2, "org-2", "free", "paid_org", scheduled),
      add.bind(3, "org-3", "paid_org", "free", scheduled),
      add.bind(4, "org-4", "free", "none", active),
      purchase.bind("purchase-1", 1, active),
      purchase.bind("purchase-2", 2, active),
    ]);
    const after = await migrate(mf, "SLOPBOT_DB", migrationsDir, (file) => file === "0280_slopbot_marketplace_pending_effective_at.sql");
    expect(after.map((entry) => entry.error)).toEqual([undefined]);
    const rows = db.prepare("SELECT plan_tier, pending_plan_tier, effective_at, pending_effective_at FROM slopbot_marketplace_accounts ORDER BY account_id");
    const read = async () => (await rows.all()).results.map((row) => [row["plan_tier"], row["pending_plan_tier"], row["effective_at"], row["pending_effective_at"]]);
    expect(await read()).toEqual([
      ["paid_org", "free", active, scheduled],
      ["free", "paid_org", active, scheduled],
      ["paid_org", "free", scheduled, scheduled],
      ["free", "none", active, 0],
    ]);

    const runtime = ManagedRuntime.make(Layer.mergeAll(d1(db), webCrypto));
    try {
      const send = async (accountId: number, action: string, date: string, paid: boolean) => {
        const deliveryId = `delivery-${accountId}`;
        const parsed = parsePurchase(accountId, {
          action,
          effective_date: date,
          marketplace_purchase: {
            account: { id: accountId, login: `org-${accountId}`, type: "Organization" },
            plan: paid
              ? { id: 102, name: "Organization Gate", monthly_price_in_cents: 4900, yearly_price_in_cents: 49000 }
              : { id: 101, name: "Free", monthly_price_in_cents: 0, yearly_price_in_cents: 0 },
          },
        });
        await runtime.runPromise(deliverPurchase({ ...parsed, accountId, deliveryId }, [{ deliveryId, number: accountId }]));
      };
      await send(1, "pending_change_cancelled", "2027-02-01T00:00:00Z", true);
      await send(2, "changed", "2027-01-20T00:00:00Z", true);
      await send(3, "purchased", "2027-01-02T00:00:00Z", false);
      expect(await read()).toEqual([
        ["paid_org", "none", active, 0],
        ["paid_org", "none", Date.parse("2027-01-20T00:00:00Z") / 1000, 0],
        ["paid_org", "free", scheduled, scheduled],
        ["free", "none", active, 0],
      ]);
    } finally {
      await runtime.dispose();
    }
  } finally {
    await mf.dispose();
  }
}, 180_000);
