import { describe, expect, it } from "vitest";
import { attachQaProbes, type QaPageLike } from "../evidence.ts";

const barePage = (): QaPageLike => ({
  on: () => undefined,
});

describe("attachQaProbes collect", () => {
  it("does not pass a bundle whose requested overflow check never ran", async () => {
    const bundle = await attachQaProbes(barePage()).collect({ checkOverflow: true });
    expect(bundle.status).toBe("fail");
    expect(bundle.notes?.join("\n")).toContain("overflow check failed");
  });

  it("does not pass a bundle whose requested captures never ran", async () => {
    const bundle = await attachQaProbes(barePage()).collect({
      captureAriaSnapshot: true,
      screenshotPath: "evidence.png",
    });
    expect(bundle.status).toBe("fail");
    expect(bundle.notes?.join("\n")).toContain("aria snapshot failed");
    expect(bundle.notes?.join("\n")).toContain("screenshot failed");
  });

  it("does not pass a bundle whose emulator requests could not be read", async () => {
    const fetchImpl = (async () => new Response("no", { status: 500 })) as typeof fetch;
    const bundle = await attachQaProbes(barePage(), { fetchImpl }).collect({
      emulatorOrigins: ["http://127.0.0.1:9"],
    });
    expect(bundle.status).toBe("fail");
    expect(bundle.emulatorRequests?.[0]?.error).toBe("HTTP 500");
  });

  it("still passes a clean bundle with no requested captures", async () => {
    const bundle = await attachQaProbes(barePage()).collect();
    expect(bundle.status).toBe("pass");
  });
});
