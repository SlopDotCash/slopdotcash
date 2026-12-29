import { Schema } from "effect";
import type { ComponentMeta } from "../../../meta.ts";
import type { MeterProps } from "./Meter.tsx";

const full = 100;
const shared = { unit: "mb" };
const half = { value: 50 };

export const meta: ComponentMeta<MeterProps> = {
  args: { ...shared },
  examples: { "Half full": { ...half } },
  states: { Failed: { value: 0, unit: "kb", error: "No disk" } },
  bounds: { value: [0, full] },
  schema: Schema.Struct({ value: Schema.Int }),
  decorator: (story) => story(),
  play: { "Half full": () => undefined, Loading: () => undefined },
};
