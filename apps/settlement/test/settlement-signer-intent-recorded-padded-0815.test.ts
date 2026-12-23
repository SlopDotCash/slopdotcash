// spec/settlement/signer.md, "Each service key permits only its named operations, and only the approved exceptions move funds"
import { describe, expect, it } from "vitest";
import { intentOperation, intentOperationFor } from "../src/signer/intents.ts";

describe("signer intent recording spelling", () => {
  it("names a padded signer intent the same as an ordinary one", () => {
    expect(intentOperationFor(" bind_destination ")).toBe(intentOperation.BindDestination);
    expect(intentOperationFor("Sign-Monthly-Root")).toBe("MonthlyRoot");
    expect(intentOperationFor("CANCEL OBSOLETE BINDING")).toBe("CancelOwnBinding");
  });

  it("still names an ordinary signer intent as before", () => {
    expect(intentOperationFor("TestRelayerPay")).toBe("Pay");
    expect(intentOperationFor("mystery")).toBeUndefined();
    expect(intentOperationFor("")).toBeUndefined();
  });
});
