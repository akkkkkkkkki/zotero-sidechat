import type { PaperAPISessionStore } from "../conversation/paper-api-session.js";
import type { SecretReference } from "../secrets/secret-types.js";
import type { SelectionContext } from "../selection/selection-context.js";

export type ProviderKind =
  | "ollama"
  | "openai-responses"
  | "openai-compatible"
  | "anthropic"
  | "gemini"
  | "custom-http"
  | "local-agent-bridge";

export type EmbeddingRequest = {
  readonly baseUrl: string;
  readonly model: string;
  readonly texts: readonly string[];
  readonly signal: AbortSignal;
};

export type EmbeddingProvider = {
  embedTexts(request: EmbeddingRequest): Promise<readonly (readonly number[])[]>;
};

export type ProviderProfile = {
  readonly id: string;
  readonly displayName: string;
  readonly kind: ProviderKind;
  readonly baseUrl: string | null;
  readonly model: string;
  readonly secret: SecretReference;
  readonly sendMode: "local" | "remote";
  readonly enabled: boolean;
};

export type PaperReasoning = {
  readonly baseUrl: string;
  readonly model: string;
  readonly content: string;
};

export type ChatMessage = {
  readonly reasoning?: PaperReasoning;
  readonly images?: readonly string[];
  readonly role: "system" | "user" | "assistant";
  readonly content: string;
};

export type PaperModel = {
  id: string;
  name: string;
  efforts: string[];
  defaultEffort: string;
  vision: boolean;
  /** Omitted when the service reports only model IDs. */
  inputModalities?: string[];
};

export type ChatRequest = {
  readonly remoteConversation?: PaperAPISessionStore;
  readonly paperOptions?: {
    /** Local saved chat; the Codex bridge reads historical screenshots only on rebuild. */
    readonly historyPath?: string;
    readonly initialPages?: number;
    readonly pageBudget?: number;
    readonly readingMode?: "auto" | "full" | "text";
    readonly globalPrompt?: string;
    readonly images?: readonly string[];
    readonly pdfPath?: string;
    readonly effort: string;
    readonly requestId?: string;
    readonly replacesRequestId?: string;
  };
  readonly selection: SelectionContext;
  readonly messages: readonly ChatMessage[];
  readonly profile: ProviderProfile;
  /**
   * Optional opaque correlation id stamped by the caller (popup /
   * sidebar controllers stamp the conversation id) so retrieval
   * sinks (`rag-augmented-provider.ts`'s `onRetrieved`) can attribute
   * the chunks they emit back to the originating conversation.
   * Without it, a shared retrieval channel would fan retrievals out
   * to every subscriber and cross-contaminate their lookups. Library-
   * chat builds its own store outside the popup channel and leaves
   * this undefined.
   */
  readonly correlationId?: string;
};

export type ChatEvent =
  | { readonly type: "reasoning"; readonly reasoning: PaperReasoning }
  | { readonly type: "progress"; readonly text: string }
  | { readonly type: "message_start"; readonly providerId: string; readonly model: string }
  | { readonly type: "delta"; readonly text: string }
  | { readonly type: "message_end" }
  | {
      readonly type: "usage";
      readonly inputTokens: number | null;
      readonly outputTokens: number | null;
    }
  | { readonly type: "error"; readonly message: string; readonly retryable: boolean };

export type ModelProvider = {
  readonly id: string;
  readonly displayName: string;
  listPaperModels?(profile: ProviderProfile): Promise<PaperModel[]>;
  streamChat(request: ChatRequest, signal: AbortSignal): AsyncIterable<ChatEvent>;
};
