# 0009 — Durable API conversations per paper chat

Status: Accepted (user approved Responses + Conversations as the preferred API mode)

## Context

ADR 0008 introduced global paper settings and Chat Completions. Stateless requests resend retained
history and document material. The reader wants one durable server conversation per local chat,
without configuring a reading policy for each chat or losing local history.

## Decision

Keep the Codex path. Add Responses + Conversations and select it by default for compatible APIs that
demonstrate two-turn recall using a generated token and the same conversation ID. An explicit
404/405/501 from conversation creation selects Chat Completions. Authentication, quota, response
errors and inconclusive recall must not silently trigger fallback. Probe only the configured model,
on demand or on first use of an unverified automatic connection. Allow explicit protocol selection.

Store a validated optional `apiSession` in each local chat. It holds the remote ID, connection and
reading fingerprint, pending-delivery marker, and last successful request/answer. Credentials stay
in Gecko login storage. Global instructions are sent with each response; document material and
retained local history are sent only when building a session. Later turns send new user content.
Read-page tools append their results and images to that same conversation. No remote reasoning is
copied into local history or manually replayed.

Persist pending delivery before sending model input. A failed or interrupted request, regeneration,
or a changed connection/model/reading fingerprint builds a new session from retained local history.
This avoids blindly replaying an uncertain turn into an existing conversation. A successfully
recorded request ID can return its saved answer without another model call. Local deletion does not
delete remote data; disclose this in the deletion dialog and privacy documentation.

## Consequences

Settings remain global and existing chat JSON remains readable. Capabilities verified only against
the old Chat Completions protocol are reset on migration. Responses uses its own input, file, tool,
reasoning and stream schemas, while both adapters share material preparation and bounded tools.

Conversation reuse reduces upload size, not necessarily billed context. Provider retention and model
context limits still apply. There is no automatic compression yet. Rebuilds can resend large
documents, and abandoned remote conversations may persist. Deleting a remote conversation is not
assumed to delete its items. Synthetic probe cleanup is best effort and contains no user paper.

## Alternatives considered

- `previous_response_id` alone: useful for APIs without Conversations, but not implemented in this
  phase. Prefer explicit persistent chat identity; retain Chat Completions for broad compatibility.
- Assume any OpenAI-compatible endpoint supports sessions: rejected; gateways can ignore fields or
  implement only Chat Completions.
- Retry uncertain delivery against the same conversation: rejected because the server may already
  have appended the question or tool output.
- Delete remote sessions on every rebuild: deferred; provider item retention differs and local
  transcript deletion must not promise remote erasure.

## Implementation and validation

- Domain: validated session references and backwards-compatible chat persistence.
- Provider: protocol conversion, completed-stream validation, incremental sends and bounded tools.
- Integration: global auto detection, per-chat persistence callbacks and unchanged Codex routing.
- UI/docs: protocol selector, verified status, billing and retention semantics.
- Tests: mocked HTTP covers two-turn probing, incremental transmission, PDF/images, tool results,
  abort/error recovery, regeneration and fingerprint changes. Isolated Zotero with a local fixture
  verifies independent chats, reopening, persisted IDs and switching back to Codex. Real third-party
  provider credentials were not used for validation.

Protocol references:
[conversation state](https://developers.openai.com/api/docs/guides/conversation-state),
[streaming](https://developers.openai.com/api/docs/guides/streaming-responses),
[function calling](https://developers.openai.com/api/docs/guides/function-calling),
[PDF inputs](https://developers.openai.com/api/docs/guides/file-inputs).
