import { validPaperAPISession, type PaperAPISession } from "./paper-api-session.js";
import { validPaperImages, type PaperImage } from "./paper-image.js";
import { readPDFPosition, type PDFSelectionPosition } from "../selection/pdf-position.js";
import type { PaperReasoning } from "../providers/provider-types.js";
export type PaperIdentity = {
  libraryID: number;
  itemKey: string;
  title: string;
};

export type PaperQuote = {
  /** Present only for excerpts of an earlier assistant response in this chat. */
  sourceMessageId?: string;
  sourceRange?: { start: number; end: number; text: string };
  text: string;
  attachmentKey: string;
  pageLabel: string;
  pageIndex: number | null;
  pdfPosition?: PDFSelectionPosition;
};

export type PaperMessage = {
  /** Provider continuation data; never displayed as answer text. */
  reasoning?: PaperReasoning;
  images?: PaperImage[];
  /** Per-question generation IDs keep delivery retries separate from explicit regeneration. */
  requestId?: string;
  replacesRequestId?: string;
  complete?: boolean;
  superseded?: boolean;
  id: string;
  role: "user" | "assistant";
  content: string;
  quotes: PaperQuote[];
  createdAt: string;
};

export type PaperChat = {
  /** User-approved reading override for this chat's selected model. Stored images remain intact. */
  textOnly?: boolean;
  initialPages?: number;
  apiSession?: PaperAPISession;
  pendingImages?: PaperImage[];
  model?: string;
  modelScope?: string;
  effort?: string;
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: PaperMessage[];
  draft: string;
  pendingQuotes: PaperQuote[];
  status: "idle" | "streaming" | "interrupted" | "error";
  error: string | null;
};

export type PaperRecord = {
  schemaVersion: 1;
  paper: PaperIdentity;
  activeChatId: string | null;
  chats: PaperChat[];
};

export function paperKey(paper: PaperIdentity): string {
  if (
    !Number.isSafeInteger(paper.libraryID) ||
    paper.libraryID < 1 ||
    !/^[A-Z0-9]{8}$/u.test(paper.itemKey)
  ) {
    throw new Error("无法识别文献，聊天记录未写入。");
  }
  return `${String(paper.libraryID)}-${paper.itemKey}`;
}

function validSourceRange(value: unknown): boolean {
  if (value === null || typeof value !== "object") return false;
  const range = value as Record<string, unknown>;
  return (
    typeof range.start === "number" &&
    Number.isSafeInteger(range.start) &&
    range.start >= 0 &&
    typeof range.end === "number" &&
    Number.isSafeInteger(range.end) &&
    range.end > range.start &&
    typeof range.text === "string" &&
    range.text.length === range.end - range.start
  );
}

function validQuote(value: unknown): value is PaperQuote {
  if (value === null || typeof value !== "object") return false;
  const q = value as Partial<PaperQuote>;
  return (
    (q.sourceMessageId === undefined ||
      (typeof q.sourceMessageId === "string" &&
        q.sourceMessageId.length > 0 &&
        q.attachmentKey === "" &&
        q.pageLabel === "" &&
        q.pageIndex === null)) &&
    (q.sourceRange === undefined ||
      (typeof q.sourceMessageId === "string" && validSourceRange(q.sourceRange))) &&
    (q.pdfPosition === undefined ||
      (readPDFPosition(q.pdfPosition) !== undefined && q.pdfPosition.pageIndex === q.pageIndex)) &&
    typeof q.text === "string" &&
    typeof q.attachmentKey === "string" &&
    typeof q.pageLabel === "string" &&
    (q.pageIndex === null || (Number.isSafeInteger(q.pageIndex) && (q.pageIndex ?? -1) >= 0))
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Reject damaged or mismatched records instead of silently overwriting history. */
export function decodePaperRecord(text: string, paper: PaperIdentity): PaperRecord {
  const raw: unknown = JSON.parse(text);
  const invalid = (): never => {
    throw new Error("聊天记录格式不正确，原文件已保留。");
  };
  if (
    !isObject(raw) ||
    raw.schemaVersion !== 1 ||
    !isObject(raw.paper) ||
    !Array.isArray(raw.chats)
  )
    return invalid();
  const stored = raw.paper;
  if (
    typeof stored.libraryID !== "number" ||
    typeof stored.itemKey !== "string" ||
    typeof stored.title !== "string" ||
    paperKey({ libraryID: stored.libraryID, itemKey: stored.itemKey, title: stored.title }) !==
      paperKey(paper)
  )
    return invalid();
  const ids = new Set<string>();
  for (const chat of raw.chats as unknown[]) {
    if (
      !isObject(chat) ||
      (chat.textOnly !== undefined && typeof chat.textOnly !== "boolean") ||
      (chat.initialPages !== undefined &&
        (typeof chat.initialPages !== "number" ||
          !Number.isInteger(chat.initialPages) ||
          chat.initialPages < -1 ||
          chat.initialPages > 40)) ||
      (chat.apiSession !== undefined && !validPaperAPISession(chat.apiSession)) ||
      (chat.pendingImages !== undefined && !validPaperImages(chat.pendingImages)) ||
      (chat.model !== undefined && (typeof chat.model !== "string" || !chat.model.trim())) ||
      (chat.modelScope !== undefined &&
        (typeof chat.modelScope !== "string" || !chat.modelScope.trim())) ||
      (chat.effort !== undefined && (typeof chat.effort !== "string" || !chat.effort.trim())) ||
      typeof chat.id !== "string" ||
      !chat.id ||
      ids.has(chat.id) ||
      typeof chat.title !== "string" ||
      typeof chat.draft !== "string" ||
      typeof chat.createdAt !== "string" ||
      typeof chat.updatedAt !== "string" ||
      !Array.isArray(chat.pendingQuotes) ||
      !chat.pendingQuotes.every(validQuote) ||
      !Array.isArray(chat.messages) ||
      typeof chat.status !== "string" ||
      !["idle", "streaming", "interrupted", "error"].includes(chat.status) ||
      !(chat.error === null || typeof chat.error === "string")
    )
      return invalid();
    ids.add(chat.id);
    for (const message of chat.messages as unknown[]) {
      if (
        !isObject(message) ||
        (message.reasoning !== undefined &&
          (!isObject(message.reasoning) ||
            message.role !== "assistant" ||
            typeof message.reasoning.baseUrl !== "string" ||
            typeof message.reasoning.model !== "string" ||
            typeof message.reasoning.content !== "string")) ||
        (message.images !== undefined && !validPaperImages(message.images)) ||
        typeof message.id !== "string" ||
        (message.requestId !== undefined &&
          (typeof message.requestId !== "string" || !message.requestId)) ||
        (message.replacesRequestId !== undefined &&
          (typeof message.replacesRequestId !== "string" || !message.replacesRequestId)) ||
        (message.complete !== undefined && typeof message.complete !== "boolean") ||
        (message.superseded !== undefined && typeof message.superseded !== "boolean") ||
        typeof message.content !== "string" ||
        typeof message.role !== "string" ||
        !["user", "assistant"].includes(message.role) ||
        !Array.isArray(message.quotes) ||
        !message.quotes.every(validQuote) ||
        typeof message.createdAt !== "string"
      )
        return invalid();
    }
  }
  if (
    !(raw.activeChatId === null || typeof raw.activeChatId === "string") ||
    (typeof raw.activeChatId === "string" && !ids.has(raw.activeChatId))
  )
    return invalid();
  const record = raw as unknown as PaperRecord;
  for (const chat of record.chats)
    if (chat.status === "streaming") {
      chat.status = "interrupted";
      chat.error = "上次回复被中断；已保留现有内容，可以重试或继续提问。";
    }
  record.paper = { ...paper };
  return record;
}

export function createPaperChatStore(deps: {
  read: (key: string) => Promise<string | null>;
  write: (key: string, text: string) => Promise<void>;
  id?: () => string;
  now?: () => string;
}) {
  const records = new Map<string, Promise<PaperRecord>>();
  const writes = new Map<string, Promise<void>>();
  const removing = new Set<PaperChat>();
  const crypto = (globalThis as unknown as { crypto?: { randomUUID?: () => string } }).crypto;
  const id =
    deps.id ??
    (() =>
      crypto?.randomUUID?.() ??
      `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  const now = deps.now ?? (() => new Date().toISOString());

  const save = (record: PaperRecord): Promise<void> => {
    const key = paperKey(record.paper);
    // Serialize the live record after earlier removals finish, so queued drafts cannot resurrect chats.
    const previous = writes.get(key) ?? Promise.resolve();
    const next = previous
      .catch(() => undefined)
      .then(() => deps.write(key, JSON.stringify(record)));
    writes.set(key, next);
    return next;
  };
  const findChat = (record: PaperRecord, chatId: string): PaperChat => {
    const chat = record.chats.find((candidate) => candidate.id === chatId);
    if (!chat) throw new Error("当前 chat 不属于这篇文献。");
    return chat;
  };

  return {
    id,
    now,
    save,
    findChat,
    load(paper: PaperIdentity): Promise<PaperRecord> {
      const key = paperKey(paper);
      const cached = records.get(key);
      if (cached) return cached;
      const result = deps
        .read(key)
        .then(
          (text): PaperRecord =>
            text === null
              ? { schemaVersion: 1, paper: { ...paper }, activeChatId: null, chats: [] }
              : decodePaperRecord(text, paper)
        );
      records.set(key, result);
      void result.catch(() => records.delete(key));
      return result;
    },
    async create(record: PaperRecord, title?: string): Promise<PaperChat> {
      const stamp = now();
      const chat: PaperChat = {
        id: id(),
        title: title?.trim() ? title.trim() : `Chat ${String(record.chats.length + 1)}`,
        createdAt: stamp,
        updatedAt: stamp,
        messages: [],
        draft: "",
        pendingQuotes: [],
        status: "idle",
        error: null
      };
      record.chats.push(chat);
      record.activeChatId = chat.id;
      await save(record);
      return chat;
    },
    async select(record: PaperRecord, chatId: string): Promise<void> {
      findChat(record, chatId);
      record.activeChatId = chatId;
      await save(record);
    },
    async rename(record: PaperRecord, chatId: string, title: string): Promise<void> {
      if (!title.trim()) throw new Error("Chat 名称不能为空。");
      const chat = findChat(record, chatId);
      chat.title = title.trim().slice(0, 120);
      chat.updatedAt = now();
      await save(record);
    },
    isRemoving: (chat: PaperChat): boolean => removing.has(chat),
    async remove(record: PaperRecord, chatId: string): Promise<void> {
      const chat = findChat(record, chatId);
      if (chat.status === "streaming") throw new Error("请先停止回复，再删除对话。");
      if (removing.has(chat)) throw new Error("正在删除这条对话。");
      removing.add(chat);
      const key = paperKey(record.paper);
      const previous = writes.get(key) ?? Promise.resolve();
      const next = previous
        .catch(() => undefined)
        .then(async () => {
          findChat(record, chatId);
          if (chat.status === "streaming") throw new Error("请先停止回复，再删除对话。");
          const index = record.chats.indexOf(chat);
          const chats = record.chats.filter((candidate) => candidate.id !== chatId);
          const replacement = chats[Math.max(0, index - 1)]?.id ?? null;
          await deps.write(
            key,
            JSON.stringify({
              ...record,
              chats,
              activeChatId: record.activeChatId === chatId ? replacement : record.activeChatId
            })
          );
          record.chats = record.chats.filter((candidate) => candidate.id !== chatId);
          if (record.activeChatId === chatId) record.activeChatId = replacement;
        });
      writes.set(key, next);
      try {
        await next;
      } finally {
        removing.delete(chat);
      }
    },
    async moveImage(
      record: PaperRecord,
      chatId: string,
      imageId: string,
      targetId: string
    ): Promise<void> {
      const chat = findChat(record, chatId);
      if (chat.status === "streaming" || removing.has(chat))
        throw new Error("当前对话暂时不能调整图片顺序。");
      const previous = chat.pendingImages ?? [];
      const from = previous.findIndex((image) => image.id === imageId);
      const to = previous.findIndex((image) => image.id === targetId);
      if (from < 0 || to < 0) throw new Error("图片已被移除，请重新选择。");
      if (from === to) return;
      const next = [...previous];
      const image = next.splice(from, 1)[0];
      if (!image) return;
      next.splice(to, 0, image);
      chat.pendingImages = next;
      try {
        await save(record);
      } catch (error) {
        if (chat.pendingImages === next) chat.pendingImages = previous;
        throw error;
      }
    },
    async addQuote(record: PaperRecord, chatId: string, quote: PaperQuote): Promise<void> {
      const chat = findChat(record, chatId);
      if (
        !chat.pendingQuotes.some(
          (q) =>
            q.sourceMessageId === quote.sourceMessageId &&
            q.text === quote.text &&
            q.sourceRange?.start === quote.sourceRange?.start &&
            q.attachmentKey === quote.attachmentKey &&
            q.pageIndex === quote.pageIndex
        )
      ) {
        chat.pendingQuotes.push({ ...quote });
      }
      await save(record);
    },
    async flush(): Promise<void> {
      await Promise.all(writes.values());
    }
  };
}

export type PaperChatStore = ReturnType<typeof createPaperChatStore>;
