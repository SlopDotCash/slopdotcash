// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { describe, expect, it } from "vitest";
import { nextAddressChange } from "../src/screens/inbox/linkSignal.ts";

describe("inbox link signal", () => {
  it("settles a wait aborted after it starts instead of hanging", async () => {
    const controller = new AbortController();
    let settled = false;
    const waiting = nextAddressChange(controller.signal).then(() => {
      settled = true;
    });
    controller.abort();
    await waiting;
    expect(settled).toBe(true);
  });
});
