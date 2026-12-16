// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { errorText } from "../src/kernels/errorText.ts";

describe("errorText protocol-relative URLs", () => {
  it("redacts a protocol-relative URL instead of recording its host and query", () => {
    expect(errorText("fetch failed for //rpc.example.com/v1?api-key=secret123 after 3 tries")).toBe("fetch failed for <url> after 3 tries");
    expect(errorText("//rpc.example.com/v1?api-key=secret123 refused")).toBe("<url> refused");
    expect(errorText('endpoint="//rpc.example.com/v1?api-key=secret123" refused')).toBe('endpoint="<url> refused');
  });

  it("redacts one after any punctuation delimiter, not only whitespace or a quote", () => {
    expect(errorText("fetch failed,//rpc.example.com/v1?api-key=secret123 after 3 tries")).toBe("fetch failed,<url> after 3 tries");
    expect(errorText("fetch failed;//rpc.example.com/v1?api-key=secret123 after 3 tries")).toBe("fetch failed;<url> after 3 tries");
    expect(errorText("endpoint `//rpc.example.com/v1?api-key=secret123 refused")).toBe("endpoint `<url> refused");
  });

  it("keeps ordinary slashes and scheme URLs as they were", () => {
    expect(errorText("ratio 1 // 2 held")).toBe("ratio 1 // 2 held");
    expect(errorText("GET /v1/items failed")).toBe("GET /v1/items failed");
    expect(errorText("path a//b held")).toBe("path a//b held");
    expect(errorText("ratio 1//2 held")).toBe("ratio 1//2 held");
    expect(errorText("fetch failed for https://rpc.example.com/v1?api-key=secret123")).toBe("fetch failed for <url>");
    expect(errorText("")).toBe("unknown error");
  });
});
