import { describe, expect, it } from "vitest";
import { createR2BucketClient } from "../../alchemy.ts";

describe("R2 list pagination", () => {
  it("refuses a Cloudflare API cursor that does not advance instead of listing forever", async () => {
    let calls = 0;
    const client = createR2BucketClient({
      kind: "api",
      accountId: "acct-test",
      bucket: "state-bucket",
      apiToken: "token-test",
      fetch: () => {
        calls += 1;
        return Promise.resolve(
          Response.json({
            success: true,
            result: [{ key: "k" }],
            result_info: { cursor: "same", is_truncated: true },
          }),
        );
      },
    });
    await expect(client.listKeys("")).rejects.toThrow(/list cursor did not advance/);
    expect(calls).toBe(2);
  });

  it("refuses an S3 continuation token that does not advance instead of listing forever", async () => {
    let calls = 0;
    const client = createR2BucketClient({
      kind: "s3",
      accountId: "acct-test",
      bucket: "state-bucket",
      accessKeyId: "key-id",
      secretAccessKey: "secret-key",
      fetch: () => {
        calls += 1;
        return Promise.resolve(
          new Response(
            "<ListBucketResult><Contents><Key>k</Key></Contents><IsTruncated>true</IsTruncated><NextContinuationToken>same</NextContinuationToken></ListBucketResult>",
          ),
        );
      },
    });
    await expect(client.listKeys("")).rejects.toThrow(/continuation token did not advance/);
    expect(calls).toBe(2);
  });

  it("still walks advancing cursors to the last page", async () => {
    const pages = [
      { success: true, result: [{ key: "a" }], result_info: { cursor: "one", is_truncated: true } },
      { success: true, result: [{ key: "b" }], result_info: { cursor: "two", is_truncated: false } },
    ];
    const client = createR2BucketClient({
      kind: "api",
      accountId: "acct-test",
      bucket: "state-bucket",
      apiToken: "token-test",
      fetch: () => Promise.resolve(Response.json(pages.shift())),
    });
    await expect(client.listKeys("")).resolves.toEqual(["a", "b"]);
  });
});
