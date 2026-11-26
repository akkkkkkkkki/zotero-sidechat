# 0008 — Global paper settings and capability-aware API adapter

Status: Accepted

## Context

The paper sidebar previously assumed a local Codex bridge. Reusable distribution needs a
user-configured API connection and an explicit document-input policy, without asking the reader to
configure each conversation.

## Decision

Persist one versioned global paper-settings object in Zotero preferences. Reading mode and answer
instructions are resolved for each new request, never copied into chat records. Existing per-chat
Codex model/effort overrides remain supported. API credentials are stored by normalized endpoint in
Gecko login storage, separately from preferences.

Keep the Codex adapter and add an OpenAI-compatible Chat Completions adapter. Use one explicit
capability-verification action with synthetic text, image, PDF and function-call fixtures. Represent
capability as yes/no/unknown; do not infer it from model IDs or treat all HTTP failures as lack of
support. Allow advanced overrides. Discovery does not automatically make billable inference
requests.

Read modes are automatic text plus optional page tools, full document, and text only. The
authenticated local bridge supplies only the current PDF file or bounded rendered pages; API
credentials remain in Zotero. Model tool arguments contain page numbers, never paths. The bridge
retains its bearer, Host and Origin checks. Full file input is bounded at 45 MiB, all-page rendering
at 40 pages, and API tool reading at 16 pages per question.

Codex resumes durable threads. A reading-mode fingerprint change rebuilds context; switching
connection type advances a global connection epoch so returning to Codex cannot silently resume
before intervening API messages. Local chat records are retained. Stateless API requests include
selected history each time. Missing historical image capability is made explicit to the model
instead of preventing text follow-ups.

## Consequences

One global control applies on the next send, including existing chats. API usage and token costs
differ from Codex session restoration and must be described in the UI and documentation. No real API
credential is needed for automated tests: mocked HTTP and isolated Zotero integration verify wire
behavior; provider-specific live validation remains necessary for each user endpoint.

Context rebuild preserves available text history but does not automatically resend every old image.
Native PDF support can differ from image support. Detection can remain inconclusive, so it is not a
universal compatibility guarantee.

## Alternatives considered

- Per-chat reading settings: rejected to avoid repetitive configuration and conflicting defaults.
- Model-name capability tables alone: rejected because compatible gateways can expose different
  behavior under the same ID.
- Automatically probing every listed model: rejected because it adds unnecessary requests and can
  incur significant usage.
- Assuming every provider has server-side conversation persistence: rejected; persistence needs a
  protocol-specific implementation.
