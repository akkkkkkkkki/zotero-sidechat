# Understandable paper settings

The reader should choose how to read a paper without understanding API transport. Keep the wide
layout and persistent action bar from the previous change.

Common settings show three labeled radio options with short descriptions: automatic reading
(recommended), whole-paper text and images (higher usage), and text only. Make them directly
comparable. When a configured API lacks verified visual/tool capability, explain the actual text
fallback beside the choice. Whole-paper mode must point to verification if neither file nor image
support is confirmed. Changing wording must not change saved reading values or silently select a
different mode.

Move protocol selection, capability overrides and transfer/limits documentation into one collapsed
Advanced section. Keep plain-language text/image availability and the verification action visible.
Use “希望 AI 怎样回答” for the editable global prompt. Scope and next-turn effect are stated once in
the footer. Retain the existing protocol and capability values when Advanced is closed.

Implementation: refactor the settings view and its scoped styles; keep provider and storage logic
unchanged. Verify radio persistence, capability-dependent explanations, hidden-value preservation,
and wide/narrow/short Zotero layouts with Advanced both open and closed. Package and install after
repository checks, preserving local settings and chats.
