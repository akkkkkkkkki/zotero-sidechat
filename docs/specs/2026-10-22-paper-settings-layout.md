# Paper settings layout

The requested change widens the existing settings dialog and keeps Validate and Save visible. Retain
the current grayscale appearance and all setting behavior.

Use a roughly 900 px dialog, bounded by the Zotero window. Its header and footer stay outside the
scrollable content. On wide windows, put connection/model controls on the left and reading,
instructions and capabilities on the right, separated by a subtle rule. At narrow widths, reflow
into a single column. Keep model discovery beside the model field when space permits.

Implementation: isolate paper-specific styles, add a scrolling layout wrapper and separate footer,
and size only this dialog's host. Preserve notices as modal feedback. While an operation runs,
disable both the content and footer actions so the fixed buttons cannot start concurrent requests.

Validation: inspect real Zotero at wide, narrow and short window sizes, including expanded advanced
settings and the content scrolled to both ends. Verify both footer buttons remain in the viewport,
there is no horizontal overflow, fields reflow, and validation/save still work. Run repository
checks, package, back up the installed plugin and install the result.
