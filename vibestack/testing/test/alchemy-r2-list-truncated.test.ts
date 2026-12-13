import { describe, expect, it } from "vitest";
import { createR2BucketClient } from "../../alchemy.ts";

const apiClient = (pages: ReadonlyArray<unknown>) => {
  let call = 0;
  return createR2BucketClient({
    kind: "api",
    accountId: "acct123",
    bucket: "state-bucket",
    apiToken: "cf-token",
    fetch: () => Promise.resolve(new Response(JSON.stringify(pages[Math.min(call++, pages.length - 1)]), { status: 200 })),
  });
};

const s3Client = (pages: ReadonlyArray<string>) => {
  let call = 0;
  return createR2BucketClient({
    kind: "s3",
    accountId: "acct123",
    bucket: "state-bucket",
    accessKeyId: "AKIAEXAMPLE",
    secretAccessKey: "SECRETEXAMPLE",
    fetch: () => Promise.resolve(new Response(pages[Math.min(call++, pages.length - 1)], { status: 200 })),
  });
};

describe("R2 list truncation without a cursor", () => {
  it("refuses a truncated API page that carries no cursor instead of returning a partial list", async () => {
    const missing = apiClient([{ success: true, result: [{ key: "stack/prod/a.json" }], result_info: { is_truncated: true } }]);
    await expect(missing.listKeys("stack/prod/")).rejects.toThrow(/truncated.*cursor/i);

    const empty = apiClient([{ success: true, result: [{ key: "stack/prod/a.json" }], result_info: { is_truncated: true, cursor: "" } }]);
    await expect(empty.listKeys("stack/prod/")).rejects.toThrow(/truncated.*cursor/i);
  });

  it("refuses a truncated S3 page that carries no continuation token", async () => {
    const missing = s3Client(["<ListBucketResult><IsTruncated>true</IsTruncated><Contents><Key>stack/prod/a.json</Key></Contents></ListBucketResult>"]);
    await expect(missing.listKeys("stack/prod/")).rejects.toThrow(/truncated.*continuation token/i);

    const empty = s3Client([
      "<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken></NextContinuationToken><Contents><Key>stack/prod/a.json</Key></Contents></ListBucketResult>",
    ]);
    await expect(empty.listKeys("stack/prod/")).rejects.toThrow(/truncated.*continuation token/i);
  });

  it("still walks advancing cursors and returns a complete untruncated page", async () => {
    const api = apiClient([
      { success: true, result: [{ key: "stack/prod/a.json" }], result_info: { is_truncated: true, cursor: "page-2" } },
      { success: true, result: [{ key: "stack/prod/b.json" }], result_info: { is_truncated: false } },
    ]);
    await expect(api.listKeys("stack/prod/")).resolves.toEqual(["stack/prod/a.json", "stack/prod/b.json"]);

    const s3 = s3Client([
      "<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>page-2</NextContinuationToken><Contents><Key>stack/prod/a.json</Key></Contents></ListBucketResult>",
      "<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>stack/prod/b.json</Key></Contents></ListBucketResult>",
    ]);
    await expect(s3.listKeys("stack/prod/")).resolves.toEqual(["stack/prod/a.json", "stack/prod/b.json"]);
  });
});
