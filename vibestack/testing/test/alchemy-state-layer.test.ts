import { describe, expect, it } from "vitest";
import { resolveAlchemyStateLayer } from "../../alchemy.ts";

describe("resolveAlchemyStateLayer remote-state environment", () => {
  it("refuses a partly configured R2 state environment instead of forking to local state", async () => {
    await expect(
      resolveAlchemyStateLayer({
        env: {
          R2_STATE_BUCKET: "state-bucket",
          CLOUDFLARE_ACCOUNT_ID: "acct-test",
          R2_STATE_ACCESS_KEY_ID: "key-id",
        },
      }),
    ).rejects.toThrow(/missing R2_STATE_SECRET_ACCESS_KEY/);
    await expect(
      resolveAlchemyStateLayer({ env: { R2_STATE_SECRET_ACCESS_KEY: "secret-key" } }),
    ).rejects.toThrow(/missing R2_STATE_BUCKET, CLOUDFLARE_ACCOUNT_ID, R2_STATE_ACCESS_KEY_ID/);
  });

  it("refuses an unknown state store instead of forking to local state", async () => {
    await expect(resolveAlchemyStateLayer({ env: { ALCHEMY_STATE_STORE: "gcs" } })).rejects.toThrow(
      /ALCHEMY_STATE_STORE "gcs" is not a known state store/,
    );
  });
});
