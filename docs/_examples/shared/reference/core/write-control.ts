import { writeControl } from "@webmcp-agents/core";
import type { FieldControl } from "@webmcp-agents/core";

// Fill a field so the page's own listeners (React's onChange
// included) hear it, as they would a person's typing.
export function fillEmail(form: HTMLFormElement, email: string) {
  const field = form.elements.namedItem("email");
  if (field instanceof HTMLInputElement) writeControl(field, email);
}

// Tick a checkbox with a click, only when it is not ticked yet.
export function acceptTerms(box: FieldControl) {
  writeControl(box, true, true);
}
