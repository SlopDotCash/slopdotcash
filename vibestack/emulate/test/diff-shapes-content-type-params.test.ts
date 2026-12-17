import { describe, expect, it } from "vitest";
import { diffShapes, type ResponseShape } from "../verify.ts";

const shape = (contentType: string): ResponseShape => ({ status: 200, contentType, body: { kind: "object", fields: {} } });

describe("diffShapes content-type parameters", () => {
  it("compares parameters canonically when they are not ignored", () => {
    const result = diffShapes(
      shape("application/json; charset=UTF-8; version=1"),
      shape('application/json;version="1";charset=utf-8'),
      { ignoreContentTypeParams: false },
    );
    expect(result.ok).toBe(true);
    expect(diffShapes(shape("application/json; charset=utf-8"), shape("application/json; charset=latin1"),
      { ignoreContentTypeParams: false }).ok).toBe(false);
  });
});
