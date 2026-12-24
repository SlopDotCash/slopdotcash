import type { SyntheticEvent } from "react";
import { activates, focusable } from "../../gen/ui__controls.ts";

const refuse = (event: SyntheticEvent) => {
  event.preventDefault();
  event.stopPropagation();
};

// spec/ui/controls.md, "A disabled or busy control refuses activation and stays named"
export function controlState(disabled = false, busy = false) {
  const isDisabled = disabled === true;
  const isBusy = busy === true;
  const control = { disabled: isDisabled, busy: isBusy, named: true };
  return {
    disabled: !focusable(control),
    ...(activates(control) ? {} : { "aria-disabled": true as const, onClickCapture: refuse }),
    ...(isBusy ? { "aria-busy": true as const } : {}),
  };
}
