// spec/operations/notifications.md, "The Inbox shows one delivery word and never the address, digest, provider reference or attempt count"
import { describe, expect, it } from "vitest";
import { emailDeliveryLabel } from "../src/projections/notices.ts";
describe("email delivery recorded padded", () => {
  it("still reads as its delivery label", () => {
    expect(emailDeliveryLabel(" Delivered " as never)).toBe("Email: delivered");
    expect(emailDeliveryLabel("FAILED" as never)).toBe("Email: failed");
    expect(emailDeliveryLabel("\tqueued\n" as never)).toBe("Email: queued");
    expect(emailDeliveryLabel("uncertain")).toBe("Email: uncertain");
  });
  it("still reads an unknown delivery as no label", () => {
    expect(emailDeliveryLabel(" bounced " as never)).toBeUndefined();
    expect(emailDeliveryLabel("   " as never)).toBeUndefined();
  });
});
