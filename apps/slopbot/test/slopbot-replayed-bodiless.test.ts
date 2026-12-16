// spec/slopbot/valueRequests.md, "A value job's GitHub read reuses a stored answer only when GitHub confirms it unchanged"
import { describe, expect, it } from "vitest";
import { HttpClientRequest } from "effect/http";
import { replayedAnswer } from "../src/value/reads/replayed.ts";

const request = HttpClientRequest.get("https://api.github.com/repos/example/widget");

describe("replayedAnswer (spec/slopbot/valueRequests.md, \"A value job's GitHub read reuses a stored answer only when GitHub confirms it unchanged\")", () => {
  it("replays a stored bodiless answer instead of throwing in the Response constructor", () => {
    for (const status of [204, 205, 304]) {
      expect(replayedAnswer(request, status, {}, new Uint8Array(0)).status).toBe(status);
    }
  });

  it("still replays a stored answer with a body", () => {
    expect(replayedAnswer(request, 200, { "content-type": "application/json" }, new TextEncoder().encode("{}")).status).toBe(200);
  });
});
