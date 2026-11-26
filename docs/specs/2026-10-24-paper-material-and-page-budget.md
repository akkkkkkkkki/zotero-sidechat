# Independent initial material and follow-up page allowance

Approved direction: the composer overflow menu contains “更多设置”, which opens global paper
settings. Put initial text / text plus first N pages / text plus all pages in Advanced. Keep the
per-question 0/4/8/16 additional-page allowance in normal settings. Show page-reading progress.

Initial material is snapshotted on the first send of each chat. All choices retain extracted paper
text. Existing chats keep that snapshot when global defaults change. Follow-up limits are captured
for each request and excluded from persistent conversation identity. Enforce the cumulative limit
before rendering in all three provider paths; initial attachments and user screenshots are excluded.
A zero allowance does not remove earlier material. Preserve legacy request behavior for old clients
and migrate saved settings explicitly.

Validate settings storage, UI entry point, material scope, allowance enforcement across multiple
calls, no full-document replay on resumed conversations, and both proxy routes. Chat Completions
must disclose repeated initial material per request. Existing PDF/context limits remain explicit.

Settings layout refinement: use three categories (阅读与回答, 连接与模型, 高级设置), with reading
selected initially. Render category navigation on the left on wide windows and as top tabs on narrow
windows. Keep one panel visible, retain unsaved fields across navigation, and support keyboard
navigation. Put verification next to connection status and retain one global Save action in a fixed
footer. Align labels and controls by row and collapse lengthy explanations.

Connection UI refinement (2026-10-30): keep automatic selection internal. Remove the API session
section from Advanced. Expose a collapsed recovery control on the Connection page only after a typed
compatibility failure, or when an existing manual override needs management. Preserve saved
overrides and do not interpret authentication errors as compatibility failures.

Refinement (2026-11-26): use a numeric input for any integer from 0 to 16 additional pages per
question, with no recommendation label.
