// spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"
import { describe, expect, it } from "vitest";
import { nextRevalidation } from "../src/session/signals.ts";

describe("revalidation wait", () => {
  it("settles a revalidation wait its signal aborts", async () => {
    const controller = new AbortController();
    let settled = false;
    const waiting = nextRevalidation(controller.signal).then(() => {
      settled = true;
    });
    controller.abort();
    await waiting;
    expect(settled).toBe(true);
    await nextRevalidation(AbortSignal.abort());
  }, 1000);
});
