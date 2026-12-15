---
description: "Writes a value into a native form control the way a person's input would, so the page's own listeners hear it."
---

# `writeControl`

Writes a value into a native form control the way a person's input would, so the page's own listeners (React's
included) hear it. The cursor types with it, and a tool's call writes with it when nothing animates.

Reference tier: a building block. `@webmcp-agents/core` exports it for code that builds its own layer on the library; most apps never import it.

## Import

```ts
import { writeControl } from "@webmcp-agents/core";
import type { FieldControl, FieldValue } from "@webmcp-agents/core";
```

## Example

<include meta='title="fill.ts"'>/_examples/shared/reference/core/write-control.ts</include>

## Options

`writeControl(field, value, press?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `field` | `FieldControl` | required | The control to write: an `<input>`, `<select>` or `<textarea>`. A custom widget (an element with a `role`) is not a control and is never written. |
| `value` | `FieldValue` | required | Text for a text field or a select (`string`), or checked for a checkbox or radio (`boolean`). |
| `press` | `boolean` | `false` | For a checkbox or radio: toggle it with a click, and only when its state differs, as a person would. React listens to `click` on those. A radio is only ever turned on. Ignored for other controls. |

## Returns

Nothing. The control holds the value, and the page has heard `input` and `change` (or, with `press`, a `click`).

## Notes

- A text value goes through the element prototype's `value` setter, the one React does not track, so React's `onChange` fires.
- Without `press`, a checkbox's `checked` is set directly and `input` and `change` are dispatched.
- With `press` and a box already in the asked state, nothing happens and no event fires.
- It never moves the cursor and never checks `isTrusted`: the events it dispatches are not the person's.

## See also

- [Define a tool](../../build/define-a-tool.mdx), where the cursor writes each parameter into its field
- [`locate`](./locate.md), which finds a parameter's field
- [`installAgentVisuals`](./install-agent-visuals.md)
