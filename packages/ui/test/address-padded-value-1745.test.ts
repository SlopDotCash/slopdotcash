import { describe, expect, it } from "vitest";
import { Address } from "../src/components/Address.tsx";

type Element = { props: Record<string, unknown> & { children?: unknown } };

describe("an address recorded with padding", () => {
  it("shows and copies the trimmed address under the default names", () => {
    const element = Address({ value: "  0xabc  ", label: " ", copyLabel: "" }) as unknown as Element;
    const [shown, copy] = element.props.children as Element[];
    expect(shown.props["aria-label"]).toBe("Address");
    expect(shown.props.children).toBe("0xabc");
    expect(copy.props.text).toBe("0xabc");
    expect(copy.props.label).toBe("Copy address");
  });
  it("keeps an ordinary address and its names", () => {
    const element = Address({ value: "0xabc", label: "Wallet", copyLabel: "Copy wallet" }) as unknown as Element;
    const [shown, copy] = element.props.children as Element[];
    expect(shown.props["aria-label"]).toBe("Wallet");
    expect(shown.props.children).toBe("0xabc");
    expect(copy.props.label).toBe("Copy wallet");
  });
});
