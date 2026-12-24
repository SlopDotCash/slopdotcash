import { describe, expect, it } from "vitest";
import { emailDeliveryLabel } from "../src/projections/notices.ts";

const label = (delivery: string) => emailDeliveryLabel(delivery as never);

describe("an email delivery recorded in capitals", () => {
  it("still shows its label", () => {
    expect(label("Delivered")).toBe("Email: delivered");
    expect(label(" QUEUED ")).toBe("Email: queued");
    expect(label("Uncertain")).toBe("Email: uncertain");
    expect(label("delivered")).toBe("Email: delivered");
  });
  it("still shows no label for an unknown state", () => {
    expect(label("bounced")).toBeUndefined();
  });
});
