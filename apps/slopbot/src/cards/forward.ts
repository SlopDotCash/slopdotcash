// spec/slopbot/cardPages.md, "The site passes on only the signed-in member's own ID, and is plainly not on without the card service"
import type { Fetcher } from "@repo/platform/bindings";

export interface NoticeForwarded {
  readonly status: number;
  readonly body: string;
}

const signatureHeader = "stripe-signature";

/** @throws {unknown} */
export async function forwardNotice(fetcher: Fetcher, url: string, bytes: Uint8Array<ArrayBuffer>, signature: string): Promise<NoticeForwarded> {
  const answer = await fetcher.fetch(new Request(url, { method: "POST", headers: { "content-type": "application/json", [signatureHeader]: signature }, body: bytes }));
  return { status: answer.status, body: await answer.text() };
}
